// /free-tools/checklists/[form] — one trilingual checklist page
// (Dec 3, 2026). Server wrapper: resolves the slug to the platform's
// EXISTING checklist template (src/lib/formChecklists.ts — EN titles
// verbatim, never retyped) or the beneficiary checklist, and hands
// the items to ChecklistDetail (language switcher + print).
// The I-765 standalone checklist is PENDING, not invented: no
// standalone I-765 template exists in this codebase, so the page
// says so and names the exact gap instead of publishing an
// unverified list.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import ChecklistDetail, { type ChecklistDetailItem } from "@/components/free-tools/ChecklistDetail";
import { getTemplate } from "@/lib/formChecklists";
import {
  BENEFICIARY_CHECKLIST,
  CHECKLIST_ITEM_TRANSLATIONS,
  CHECKLIST_PACKET,
  loc,
  type QualifierLang,
} from "@/lib/sponsorQualifier";

const TEMPLATE_TO_SLUG: Record<string, string> = {
  "i130-nvc": "i-130",
  n400: "n-400",
  i90: "i-90",
  i485: "i-485",
  i131: "i-131",
  i765: "i-765",
  beneficiary: "beneficiary-assets",
};

export function generateStaticParams() {
  return CHECKLIST_PACKET.map((e) => ({
    form: TEMPLATE_TO_SLUG[e.templateId] ?? e.templateId,
  }));
}

const SLUG_TO_TEMPLATE: Record<string, string> = {
  "i-130": "i130-nvc",
  "n-400": "n400",
  "i-90": "i90",
  "i-485": "i485",
  "i-131": "i131",
  "i-765": "i765",
  "beneficiary-assets": "beneficiary",
};

const FORM_META: Record<string, { title: string; description: string }> = {
  "i-130": {
    title: "I-130 checklist (EN/ES/HT) — Immigration with NIPTEI",
    description: "Trilingual document checklist for Form I-130, Petition for Alien Relative (+ NVC consular). Print or save as PDF.",
  },
  "n-400": {
    title: "N-400 checklist (EN/ES/HT) — Immigration with NIPTEI",
    description: "Trilingual document checklist for Form N-400, Application for Naturalization. Print or save as PDF.",
  },
  "i-90": {
    title: "I-90 checklist (EN/ES/HT) — Immigration with NIPTEI",
    description: "Trilingual document checklist for Form I-90, Green Card renewal / replacement. Print or save as PDF.",
  },
  "i-485": {
    title: "I-485 checklist (EN/ES/HT) — Immigration with NIPTEI",
    description: "Trilingual document checklist for Form I-485, Adjustment of Status. Print or save as PDF.",
  },
  "i-131": {
    title: "I-131 checklist (EN/ES/HT) — Immigration with NIPTEI",
    description: "Trilingual document checklist for Form I-131, Travel Document / Advance Parole. Print or save as PDF.",
  },
  "i-765": {
    title: "I-765 checklist — pending | Immigration with NIPTEI",
    description: "The standalone I-765 checklist is pending — no standalone I-765 checklist exists in this codebase yet, so none was invented.",
  },
  "beneficiary-assets": {
    title: "Beneficiary checklist — your income & assets for the I-864 (EN/ES/HT) | Immigration with NIPTEI",
    description: "Trilingual 1-page checklist: the beneficiary's own income and assets for Form I-864. Print or save as PDF.",
  },
};

export function generateMetadata({ params }: { params: { form: string } }): Metadata {
  const meta = FORM_META[params.form];
  if (!meta) return { title: "Checklist not found | Immigration with NIPTEI" };
  return { title: meta.title, description: meta.description };
}

function beneficiaryItems(): ChecklistDetailItem[] {
  return BENEFICIARY_CHECKLIST.map((row, i) => ({
    id: `beneficiary-${i}`,
    en: row.note ? `${loc(row.title, "en")} — ${loc(row.note, "en")}` : loc(row.title, "en"),
    es: row.note ? `${loc(row.title, "es")} — ${loc(row.note, "es")}` : loc(row.title, "es"),
    ht: row.note ? `${loc(row.title, "ht")} — ${loc(row.note, "ht")}` : loc(row.title, "ht"),
    condition: null,
  }));
}

export default function ChecklistFormPage({ params }: { params: { form: string } }) {
  const templateId = SLUG_TO_TEMPLATE[params.form];
  if (!templateId) notFound();
  const entry = CHECKLIST_PACKET.find((e) => e.templateId === templateId);
  if (!entry) notFound();

  const title = (lang: QualifierLang) => loc(entry.title, lang);

  if (!entry.ready) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-10">
        <ChecklistDetail
          formCode={entry.formCode}
          titleEn={title("en")}
          titleEs={title("es")}
          titleHt={title("ht")}
          introEn="This checklist is not published yet."
          items={[]}
          pending
          pendingNoteEn="PENDING — no standalone I-765 checklist exists in this codebase (Form I-765 appears only inside the I-485 and I-821 checklists), and the item-level content was not verified against the current Form I-765 instructions in this build. No list was invented. Until it is verified, use the I-765 items inside the I-485 checklist above where they apply, and check the current Form I-765 instructions at uscis.gov — or ask an attorney or DOJ-accredited representative."
        />
      </main>
    );
  }

  let items: ChecklistDetailItem[] = [];
  let introEn =
    "The platform's existing checklist for this form — document titles in English, Español and Kreyòl Ayisyen. A checklist, not legal advice. Confirm the current form edition at uscis.gov before you file.";
  if (templateId === "beneficiary") {
    items = beneficiaryItems();
    introEn =
      "One page: everything the beneficiary (the person being sponsored) needs for their own income and assets on Form I-864 — in English, Español and Kreyòl Ayisyen. A checklist, not legal advice. Only USCIS decides whether income or assets are sufficient.";
  } else {
    const template = getTemplate(templateId);
    if (!template) notFound();
    items = template.checklist.map((c) => {
      const tr = CHECKLIST_ITEM_TRANSLATIONS[c.id];
      return {
        id: c.id,
        en: c.title,
        es: tr?.es ?? null,
        ht: tr?.ht ?? null,
        condition: c.condition ?? null,
      };
    });
  }

  return (
    <main className="mx-auto max-w-3xl px-4 py-10 pb-24">
      <ChecklistDetail
        formCode={entry.formCode}
        titleEn={title("en")}
        titleEs={title("es")}
        titleHt={title("ht")}
        introEn={introEn}
        items={items}
        pending={false}
        pendingNoteEn={null}
      />
    </main>
  );
}
