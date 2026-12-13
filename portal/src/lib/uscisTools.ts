// Official USCIS tools hub — data (Dec 12, 2026, USCIS gap audit).
//
// The founder asked what uscis.gov offers that our clients are
// missing. The audit (Dec 12, 2026) walked the USCIS Tools and
// Resources page and every client-facing tool on uscis.gov, and
// checked each one against this platform. What was genuinely
// missing was not more of our own tools — it was a guided door to
// the GOVERNMENT's own free tools: the civil-surgeon locator, the
// class locator, the office locator, e-Request, the appointments
// rules, the asylum EAD clock, the new-immigrant guide, and the
// multilingual center were taught nowhere or linked nowhere here.
//
// Rules this data is built under:
//   * DEEP LINKS ONLY. Every entry walks the client to the real
//     tool on a U.S. government domain. Nothing here embeds,
//     imitates, or scrapes a USCIS tool, and nothing here shows
//     live USCIS data (live case status stays impossible before
//     May 2027 — see the Honest Waiting Card on /case-status).
//   * EVERY FACT IS SOURCED. Each entry names the official USCIS
//     page it was verified on (Dec 12, 2026) and prints that
//     source on the hub page. No fee amounts are stated here —
//     fees live on the form pages, read from Form G-1055.
//   * FREE TO READ. Education is never gated; this hub is public.
//   * ONE HOME. This lib is the single source for the hub page;
//     form pages and the footer LINK here instead of restating
//     the teaching (the no-duplicate rule).
//
// Dec 13, 2026: one entry is NOT a USCIS tool — the Department of
// Justice (EOIR) List of Pro Bono Legal Service Providers, taught
// in the last section below. It lives here because this hub is
// where clients look for the government's own free doors, and the
// people who need that list (in court, detained, facing removal)
// are the ones least able to hunt for it. Its teaching says
// plainly that it is a DOJ resource, not USCIS, and its checked
// date is its own (Dec 13, 2026). The link goes OUT to the
// official PDF at justice.gov — the list itself is never copied
// or hosted here, because EOIR updates it and a copy goes stale.

export type UscisToolEntry = {
  /** Anchor id on the hub page, e.g. "find-a-doctor". */
  id: string;
  name: string;
  /** One plain sentence: what this tool does for the client. */
  what: string;
  /** The teaching, in plain language. Every fact sourced below. */
  teach: string[];
  /** What the client should have in hand before they click. */
  youllNeed: string[];
  /** The real destination, on a U.S. government domain. */
  officialUrl: string;
  /** The button label naming the destination honestly. */
  officialLabel: string;
  /** A second official door, when USCIS itself offers two. */
  alsoUrl?: string;
  alsoLabel?: string;
  /** The official page this entry was verified against. */
  sourceName: string;
  sourceUrl: string;
  /** Per-entry checked date, when it differs from the hub-wide
   * USCIS_TOOLS_VERIFIED_DATE (the EOIR entry below was checked
   * Dec 13, 2026, a day after the USCIS entries). */
  checkedDate?: string;
  /** An optional platform page that belongs beside this tool. */
  internalHref?: string;
  internalLabel?: string;
};

export type UscisToolSection = {
  id: string;
  heading: string;
  intro: string;
  entries: UscisToolEntry[];
};

export const USCIS_TOOLS_VERIFIED_DATE = "December 12, 2026";

export const USCIS_TOOLS_SECTIONS: UscisToolSection[] = [
  {
    id: "before-you-file",
    heading: "Before you file",
    intro:
      "Three free government tools that answer the questions people ask before any form exists: What are my options? What will the government charge? Which doctor is allowed to do my medical exam?",
    entries: [
      {
        id: "explore-my-options",
        name: "Explore My Options — USCIS's own path finder",
        what: "You answer general questions about yourself, and USCIS shows the immigration paths you might be eligible for.",
        teach: [
          "USCIS's own caution, in its words: the tool \"shows options you might be eligible for, but we cannot guarantee that your application, petition, or request will be approved.\" An option on the list is a door worth checking — it is not a promise.",
          "Our own situation picker on this site does a similar job with our prices beside it. Use either one first — then check the form itself before you pay anyone anything.",
        ],
        youllNeed: [
          "Nothing personal — the tool asks general questions about your situation, not your name or case number",
        ],
        officialUrl: "https://www.uscis.gov/forms/explore-my-options",
        officialLabel: "Open Explore My Options at uscis.gov →",
        sourceName: "USCIS, Explore My Options",
        sourceUrl: "https://www.uscis.gov/forms/explore-my-options",
      },
      {
        id: "fee-calculator",
        name: "USCIS Fee Calculator — the government's own fee total",
        what: "Pick your form (or a combination of forms), answer the calculator's questions, and USCIS totals the government filing fee for you.",
        teach: [
          "A wrong fee is one of the fastest ways to get a packet rejected, so check your total twice: here on the form's own page (our government-fee line comes from the official fee schedule, Form G-1055), and again in USCIS's calculator before you pay.",
          "Paying by mail: USCIS's calculator page states that paper filings are paid by card with Form G-1450 or from a U.S. bank account with Form G-1650 — checks and money orders are no longer accepted unless you qualify for an exemption. Online filings pay through Pay.gov.",
        ],
        youllNeed: [
          "The form numbers you plan to file",
          "Your filing category, if the form asks (the calculator will prompt you)",
        ],
        officialUrl: "https://www.uscis.gov/feecalculator",
        officialLabel: "Open the USCIS Fee Calculator →",
        sourceName: "USCIS, Calculate Your Fees",
        sourceUrl: "https://www.uscis.gov/feecalculator",
        internalHref: "/forms",
        internalLabel: "See every form's government fee on its own page here →",
      },
      {
        id: "find-a-doctor",
        name: "Find a Doctor — the civil surgeon locator (Form I-693 medical exam)",
        what: "The official list of doctors USCIS has designated to perform the immigration medical exam inside the United States, searchable by ZIP code.",
        teach: [
          "Inside the U.S., the medical exam on Form I-693 must be performed by a USCIS-designated civil surgeon — your own family doctor cannot do it, and USCIS will not accept their exam. Outside the U.S., the exam is done by a panel physician authorized by the Department of State.",
          "USCIS updates the list weekly and advises checking that your doctor is still on it as close as possible to your exam appointment — a doctor who was designated last year may not be today. If you cannot use the online list, the USCIS Contact Center can give you names at 1-800-375-5283.",
          "Exam prices are set by each doctor's office, not by USCIS, so many people call two or three offices and compare before booking.",
        ],
        youllNeed: ["Your ZIP code (or the ZIP code where you want the exam)"],
        officialUrl: "https://my.uscis.gov/findadoctor",
        officialLabel: "Open Find a Doctor at my.uscis.gov →",
        alsoUrl: "https://www.uscis.gov/tools/designated-civil-surgeons",
        alsoLabel: "About designated civil surgeons at uscis.gov →",
        sourceName: "USCIS, Designated Civil Surgeons; USCIS Policy Manual, Volume 8, Part C, Chapter 5",
        sourceUrl: "https://www.uscis.gov/tools/designated-civil-surgeons",
        internalHref: "/forms/I-693",
        internalLabel: "Form I-693 on this site — what the exam involves →",
      },
    ],
  },
  {
    id: "places-and-classes",
    heading: "Find a place — and find a class",
    intro:
      "USCIS is not only a website. These locators find the real offices where your fingerprints and interviews happen, and the free classes that prepare you for citizenship.",
    entries: [
      {
        id: "office-locator",
        name: "Find a USCIS Office — field offices, asylum offices, and fingerprint centers",
        what: "USCIS's directory of its own offices, by type, so you know which kind of office handles what — before you travel.",
        teach: [
          "Field Offices hold scheduled interviews for applications not related to asylum. Asylum Offices hold asylum interviews only. Application Support Centers (ASCs) collect biometrics — fingerprints, photo, and signature — and nothing else: an ASC cannot answer questions about your case, so do not travel to one expecting case help.",
          "USCIS's rule for every office: before visiting, you must have an appointment, and you bring your printed appointment notice. There are no walk-in services.",
          "If an office closes unexpectedly (weather, emergency), USCIS posts it on its Office Closings page — and if your fingerprint appointment is affected, USCIS reschedules it automatically.",
        ],
        youllNeed: ["Your ZIP code or state"],
        officialUrl: "https://www.uscis.gov/about-us/find-uscis-office",
        officialLabel: "Open Find a USCIS Office at uscis.gov →",
        alsoUrl: "https://www.uscis.gov/about-us/find-a-uscis-office/application-support-centers",
        alsoLabel: "About Application Support Centers (biometrics) →",
        sourceName: "USCIS, Find a USCIS Office; USCIS, Application Support Centers",
        sourceUrl: "https://www.uscis.gov/about-us/find-uscis-office",
      },
      {
        id: "find-a-class",
        name: "Find a Class — free English and citizenship classes near you",
        what: "USCIS's locator for English and citizenship preparation classes and naturalization legal services, run by community organizations — many of them USCIS grant recipients.",
        teach: [
          "You search by ZIP code or address and get organizations near you that offer classes or help with the naturalization process. Many classes are free or low-cost.",
          "USCIS's own caution: the organizations keep their own listings up to date, so call the organization to confirm what it currently offers before you go.",
          "The Citizenship Resource Center is USCIS's home for the official study materials — the same official questions our Citizenship School practices with you.",
        ],
        youllNeed: ["Your ZIP code or address"],
        officialUrl: "https://my.uscis.gov/findaclass",
        officialLabel: "Open Find a Class at my.uscis.gov →",
        alsoUrl: "https://www.uscis.gov/citizenship",
        alsoLabel: "Citizenship Resource Center at uscis.gov →",
        sourceName: "USCIS, Find an English or Citizenship Preparation Class; USCIS, Citizenship Resource Center",
        sourceUrl: "https://my.uscis.gov/findaclass",
        internalHref: "/interview-prep",
        internalLabel: "Citizenship School on this site — practice the official test →",
      },
    ],
  },
  {
    id: "after-you-file",
    heading: "After you file — follow your case, and make USCIS act",
    intro:
      "Filing is the start of a long wait. These are the government's own channels for that wait — what each one can and cannot do, and the exact moment each one opens to you.",
    entries: [
      {
        id: "processing-times",
        name: "Case Processing Times — how long cases like yours are taking",
        what: "USCIS's official processing-times tool: pick your form and the office or service center handling your case, and see how long USCIS is taking.",
        teach: [
          "How to read the range: the first number is the time it took USCIS to complete half of cases like yours; the second is the time it took to complete almost all of them (93%). Your case can land anywhere in — or beyond — that range; the range is a report on finished cases, not a promise about yours.",
          "The same page shows a \"receipt date for a case inquiry.\" If your receipt date falls on or before that date, USCIS considers your case outside normal processing time — and that is the moment the e-Request below opens to you. Before that date, USCIS will not act on a delay complaint, from anyone.",
          "Your receipt notice names the office or service center to select. Picking the wrong office gives you the wrong range.",
        ],
        youllNeed: [
          "Your form number",
          "The office or service center named on your receipt notice (Form I-797C)",
        ],
        officialUrl: "https://egov.uscis.gov/processing-times/",
        officialLabel: "Open USCIS Processing Times →",
        sourceName: "USCIS, Case Processing Times",
        sourceUrl: "https://egov.uscis.gov/processing-times/",
        internalHref: "/case-status",
        internalLabel: "Our Case Tracker — your stages and deadlines, in plain language →",
      },
      {
        id: "e-request",
        name: "e-Request — the six official ways to make USCIS act on your case",
        what: "USCIS's online service-request tool (uscis.gov/e-request). It takes exactly six kinds of requests — knowing which one is yours is the whole skill.",
        teach: [
          "1 · Case outside normal processing time — only once your receipt date has passed the inquiry date on the Processing Times page above. The tool checks this itself.",
          "2 · Did not receive a notice — a receipt, appointment, or decision notice that never arrived. Report it promptly: a missed appointment is treated very differently from a late one.",
          "3 · Did not receive a card — a green card or work permit that USCIS produced and mailed but you never got.",
          "4 · Did not receive a document — another USCIS-issued document lost in the mail.",
          "5 · Appointment accommodations — request a disability or other accommodation for a scheduled appointment.",
          "6 · Typographic error — a misspelled name, wrong date, or similar USCIS mistake on a notice, card, or document they sent you.",
          "USCIS sorts each request by type and urgency, works them first-in first-out within each category, and its stated goal is resolution within 15 business days of creation.",
          "Protected cases: if your case is a VAWA, T, or U case, do not use the public online tool the usual way — call the Contact Center instead, where special identity verification protects your information. Federal law (8 U.S.C. § 1367) keeps those cases confidential.",
        ],
        youllNeed: [
          "Your receipt number (from Form I-797C)",
          "Your contact information, and the document or notice involved, if your request is about one",
        ],
        officialUrl: "https://egov.uscis.gov/e-request/Intro.do",
        officialLabel: "Open e-Request at uscis.gov →",
        sourceName: "USCIS Policy Manual, Volume 1, Part A, Chapter 4 (Service Request Management Tool); USCIS, USCIS Contact Center",
        sourceUrl: "https://www.uscis.gov/policy-manual/volume-1-part-a-chapter-4",
      },
      {
        id: "appointments",
        name: "Appointments — rescheduling biometrics, interviews, and oath ceremonies",
        what: "How USCIS appointments actually move: USCIS schedules them, and each kind has its own rescheduling door.",
        teach: [
          "Biometrics (fingerprints): reschedule inside your own USCIS online account — the request must be made before the appointment, and online requests at least 12 hours ahead. You cannot reschedule online if the appointment was already rescheduled two or more times, is within 12 hours, or has already passed; in those cases, call the Contact Center.",
          "Interviews and oath ceremonies: rescheduling is handled by the Contact Center at 800-375-5283 (TTY 800-767-1833) — and follow any instructions printed on your notice.",
          "Need a service only an office can give — an emergency travel document, proof of your immigration status, or an immigration judge's grant? You may request an appointment online or by calling the Contact Center. USCIS decides whether the service can be handled without a visit.",
          "Do not simply not show up. If USCIS does not reschedule your biometrics appointment and you do not appear, USCIS may deny your application. Bring your appointment notice and a valid, unexpired photo ID to every appointment.",
        ],
        youllNeed: [
          "Your appointment notice",
          "Your receipt number",
          "A good reason for the new date — USCIS asks for one",
        ],
        officialUrl: "https://www.uscis.gov/contactcenter",
        officialLabel: "USCIS Contact Center — appointments and rescheduling →",
        sourceName: "USCIS, USCIS Contact Center; USCIS, Application Support Centers",
        sourceUrl: "https://www.uscis.gov/contactcenter",
      },
      {
        id: "contact-center",
        name: "Talk to USCIS — Emma and the Contact Center",
        what: "USCIS's own help channels: Emma, the virtual assistant on uscis.gov, and the Contact Center's live agents.",
        teach: [
          "Emma answers questions in English and Spanish and guides you through the website; when she cannot answer, she may connect you to live chat with an agent.",
          "Live help: 800-375-5283 (TTY 800-767-1833), Monday to Friday, 8 a.m. to 8 p.m. Eastern. The automated phone system answers general questions 24 hours a day in English or Spanish and can text or email you links. Calling from outside the U.S.: 212-620-3418.",
          "Save yourself the hold time: for case status, the phone gives you the same information as Case Status Online — check online first, and call when your need is one of the things only a person can do (rescheduling, non-delivery, a typo, an expedite request).",
          "VAWA, T, and U cases: the Contact Center must verify your identity through a special process before discussing your case. Have your receipt notices and a copy of your filing ready before you call.",
        ],
        youllNeed: [
          "For a case question: your receipt notice, and be the applicant, petitioner, representative of record, or an authorized person — USCIS limits who it will discuss a case with",
        ],
        officialUrl: "https://www.uscis.gov/contactcenter",
        officialLabel: "Open the USCIS Contact Center page →",
        sourceName: "USCIS, USCIS Contact Center",
        sourceUrl: "https://www.uscis.gov/contactcenter",
        internalHref: "/case-status",
        internalLabel: "Check your case status the guided way, on this site →",
      },
    ],
  },
  {
    id: "clocks-and-countries",
    heading: "Know your clock — and your country's page",
    intro:
      "Two places where the calendar, not the paperwork, decides the outcome. Both are taught here in full because missing them costs people months.",
    entries: [
      {
        id: "asylum-ead-clock",
        name: "The 180-Day Asylum EAD Clock — when an asylum applicant may work",
        what: "The counting rule behind a work permit (Form I-765, category (c)(8)) while an asylum application (Form I-589) is pending.",
        teach: [
          "Day 150: you may FILE Form I-765 — 150 days after you filed a complete asylum application. USCIS may reject an I-765 filed before the 150 days have passed.",
          "Day 180: the earliest USCIS may ISSUE the permit. You are generally eligible when your asylum application has been pending 180 days — the 30 days between filing and eligibility are USCIS's processing window.",
          "Delays you request or cause do not count toward the 180 days. The clock pauses for things like: asking to move your asylum interview, missing a biometrics appointment or the interview, taking a long time to answer a request for evidence, or failing to appear to receive your asylum decision when the asylum office requires it. Delays caused by USCIS itself are not supposed to stop your clock.",
          "One exception: if the asylum office sent you a Recommended Approval notice, you do not wait — you may apply for the work permit immediately, with a copy of that notice.",
          "This clock is general information, not legal advice, and it is not a countdown we can see or control — USCIS and the immigration court keep the official count. Asylum cases are the ones we most strongly recommend an attorney or DOJ-accredited representative review.",
        ],
        youllNeed: [
          "The date your complete Form I-589 was filed — your clock starts there",
          "A calendar you control: note every delay and who caused it",
        ],
        officialUrl: "https://www.uscis.gov/humanitarian/refugees-asylum/asylum",
        officialLabel: "USCIS's Asylum page — the EAD clock in its words →",
        alsoUrl: "https://www.uscis.gov/i-765",
        alsoLabel: "Form I-765 at uscis.gov — the (c)(8) filing rule →",
        sourceName: "USCIS, Asylum; USCIS, Form I-765 (category (c)(8)); 8 CFR 208.7",
        sourceUrl: "https://www.uscis.gov/humanitarian/refugees-asylum/asylum",
        internalHref: "/bundles/humanitarian-asylum",
        internalLabel: "The Asylum bundle on this site — the personal statement is part of it →",
      },
      {
        id: "tps-country-pages",
        name: "TPS — your country's own page controls",
        what: "USCIS keeps one page per Temporary Protected Status country, with that country's registration dates, re-registration windows, and Federal Register notice.",
        teach: [
          "TPS changes by Federal Register notice, sometimes with little warning — a designation can be extended, or terminated with a future end date, while a summary on any website (including ours) is still catching up. Before you act on TPS, check your country's own page on uscis.gov and read its current alert.",
          "Each country page carries the dates that decide your case: who may register, the re-registration window you must not miss, and whether work permits under that designation are automatically extended and to what date.",
          "Our news page and the TPS bundle track the same notices — but the country's USCIS page is the source they are checked against, and it is the page to show an employer who questions your work permit.",
        ],
        youllNeed: ["Your country of nationality (or last habitual residence, if you have no nationality)"],
        officialUrl: "https://www.uscis.gov/tps",
        officialLabel: "Open Temporary Protected Status at uscis.gov →",
        sourceName: "USCIS, Temporary Protected Status",
        sourceUrl: "https://www.uscis.gov/tps",
        internalHref: "/bundles/tps",
        internalLabel: "The TPS bundle on this site →",
      },
    ],
  },
  {
    id: "new-life",
    heading: "Your new life here",
    intro:
      "Approval is not the finish line — it is the start of a new set of tasks. USCIS publishes a full guide for that first year, free, in the languages our clients actually speak.",
    entries: [
      {
        id: "welcome-guide",
        name: "Welcome to the United States — the official new-immigrant guide (M-618)",
        what: "USCIS's complete settling-in guide for new permanent residents: free to download in 14 languages, including Spanish and Haitian Creole.",
        teach: [
          "Inside: getting a Social Security number, finding a place to live, looking for a job, child care, transportation, taking care of your money, paying taxes, protecting yourself and your money, education, and health care — plus your rights and responsibilities as a permanent resident and how to keep your status.",
          "The same Settling in the U.S. page carries USCIS's brochure for refugees and asylees, also in Haitian Creole and Spanish, and links for education, employment, emergencies, and health care.",
          "Printed copies in English, Spanish, and Chinese can be bought through the U.S. Government Bookstore — the download itself is free.",
        ],
        youllNeed: ["Nothing — the guide is a free download, no account and no case required"],
        officialUrl: "https://www.uscis.gov/newimmigrants",
        officialLabel: "Open Settling in the U.S. at uscis.gov →",
        alsoUrl: "https://www.uscis.gov/sites/default/files/document/guides/M-618.pdf",
        alsoLabel: "The guide itself (M-618, English PDF) →",
        sourceName: "USCIS, Settling in the U.S.; USCIS, Welcome to the United States: A Guide for New Immigrants (M-618)",
        sourceUrl: "https://www.uscis.gov/newimmigrants",
      },
      {
        id: "multilingual-center",
        name: "USCIS Multilingual Resource Center — USCIS in your language",
        what: "USCIS's own library of materials in many languages — including Haitian Creole and Spanish — on green cards, citizenship, biometrics, humanitarian programs, and avoiding scams.",
        teach: [
          "Our site teaches in English, Spanish, and Haitian Creole where our locked translations reach — and says so where they stop. Where our translation stops, USCIS's center continues: filter its library by language and topic and read the government's own materials in your language.",
          "Materials are also available in American Sign Language, braille, and large print.",
        ],
        youllNeed: ["Your language — pick it from USCIS's list on the page"],
        officialUrl: "https://www.uscis.gov/tools/multilingual-resource-center",
        officialLabel: "Open the Multilingual Resource Center →",
        sourceName: "USCIS, Multilingual Resource Center",
        sourceUrl: "https://www.uscis.gov/tools/multilingual-resource-center",
      },
    ],
  },
  {
    id: "protect-yourself",
    heading: "Protect yourself",
    intro:
      "The most expensive lesson in immigration is the one a scammer teaches. USCIS publishes exactly what it will never do — learn the list, and anyone who breaks it has identified themselves.",
    entries: [
      {
        id: "common-scams",
        name: "Common Scams — what USCIS will never do",
        what: "USCIS's own catalogue of the scams targeting immigrants, and the rules that expose them.",
        teach: [
          "USCIS will only contact you through official government channels — never through your personal social media accounts. Anyone who messages you there claiming to be USCIS is not.",
          "USCIS does not accept fees by phone or email, and it does not accept Western Union, MoneyGram, PayPal, Venmo, or gift cards as payment for immigration fees. A demand for any of those is a scam, full stop.",
          "USCIS forms are free. Anyone selling you a blank form, or asking you to sign a blank or false form, is breaking the rules that protect your case.",
          "If a scammer took your money, report it to the Federal Trade Commission at ReportFraud.ftc.gov — our safety page walks the reporting steps. If you suspect immigration benefit fraud (a fake marriage, false documents, a fraudulent filing), USCIS takes tips through its USCIS Tip Form.",
        ],
        youllNeed: ["Nothing to read the warnings — and if you were targeted, keep every message, number, and receipt; they are your report"],
        officialUrl: "https://www.uscis.gov/scams-fraud-and-misconduct/avoid-scams/common-scams",
        officialLabel: "Open Common Scams at uscis.gov →",
        alsoUrl: "https://www.uscis.gov/report-fraud",
        alsoLabel: "Report suspected benefit fraud — USCIS Tip Form →",
        sourceName: "USCIS, Common Scams",
        sourceUrl: "https://www.uscis.gov/scams-fraud-and-misconduct/avoid-scams/common-scams",
        internalHref: "/safety",
        internalLabel: "Our safety page — verify any preparer before you pay →",
      },
    ],
  },
  {
    id: "free-legal-help",
    heading: "When the case needs a lawyer — free legal help",
    intro:
      "One door in this last section is not USCIS's at all, and it is the most important door on this page for anyone whose case has reached the immigration court: the Justice Department's official list of free legal service providers.",
    entries: [
      {
        id: "eoir-pro-bono-list",
        name: "Free Legal Help — the official list of pro bono legal service providers (EOIR)",
        what: "The U.S. Department of Justice (EOIR) keeps an official list of free legal service providers for people in immigration proceedings, organized by state and immigration court.",
        teach: [
          "This one is a Department of Justice (EOIR) resource, not USCIS. It is taught on this page because the people who need it most — anyone in immigration court, detained, or facing removal — are the ones whose cases have moved beyond USCIS's own tools, and they should not have to hunt for it.",
          "If you are in immigration court, detained, or facing removal, you may qualify for free legal help from a provider on this list. These are independent organizations — they are not part of NIPTEI, and we do not choose or endorse any one of them.",
          "The list is updated by the Department of Justice, so this door always opens the current official list at justice.gov. We never copy or host the list itself: a copied list goes stale, and a stale list can send you to help that has moved or closed.",
        ],
        youllNeed: [
          "Your state, and the immigration court where your case is — or where you are detained — if you know it",
          "Your A-number and your next hearing date, if you have them, for when you call a provider",
        ],
        officialUrl: "https://www.justice.gov/eoir/file/probonofulllist/dl",
        officialLabel: "Open the official free legal help list (PDF) →",
        alsoUrl: "https://www.justice.gov/eoir/list-pro-bono-legal-service-providers",
        alsoLabel: "About this list — justice.gov →",
        sourceName: "U.S. Department of Justice, EOIR, List of Pro Bono Legal Service Providers",
        sourceUrl: "https://www.justice.gov/eoir/list-pro-bono-legal-service-providers",
        checkedDate: "December 13, 2026",
      },
    ],
  },
];

export const ALL_USCIS_TOOL_ENTRIES: UscisToolEntry[] =
  USCIS_TOOLS_SECTIONS.flatMap((s) => s.entries);
