// Interview School — track library (Dec 11, 2026).
//
// This module organises the interview-prep content that already lives
// in interviewPrep.ts (question banks + what-to-bring guides) into
// five TRACKS, and adds two NEW practice banks (K-1 and asylum) plus
// their what-to-bring guides.
//
// HOUSE RULES (locked, same as interviewPrep.ts):
//   * Practice questions are platform-written from the topics USCIS
//     (or the Department of State, for consular/K-1) lists for that
//     interview. Every practice item carries the practice source
//     label stating it is NOT an official USCIS question. An officer
//     will not necessarily ask these exact questions.
//   * Prep is EDUCATION: answer truthfully, answer the question
//     asked, and stay consistent with what you filed. Never script
//     false answers. Never promise approval — see NO_GUARANTEE_NOTICE
//     in interviewPrep.ts.
//   * Asylum is a protected lane: practice means consistency with the
//     client's OWN filed I-589 statement. No new legal claims, never
//     invent facts, and if the client does not remember, they say so
//     truthfully.
//   * Video lessons are NOT recorded yet. Every slot below is
//     status "recording" with NO videoUrl — never present a slot as
//     a watchable video.
//
// DATA ONLY — no Supabase, no Stripe, no sending.

import type {
  InterviewQuestion,
  InterviewSource,
  WhatToBringGuide,
} from "./interviewPrep";
import { WHAT_TO_BRING } from "./interviewPrep";

export { NO_GUARANTEE_NOTICE } from "./interviewPrep";

// ---------------------------------------------------------------------------
// Practice sources for the two new banks. Same labelling pattern as
// interviewPrep.ts: the basedOn text states plainly that these are
// practice questions written by the platform — NOT official questions.
// ---------------------------------------------------------------------------

export const K1_SOURCE: InterviewSource = {
  label: "USCIS — Visas for Fiancé(e)s of U.S. Citizens (K-1)",
  url: "https://www.uscis.gov/family/family-of-us-citizens/visas-for-fiancees-of-us-citizens",
  basedOn:
    "Topics USCIS and the U.S. Department of State list for the K-1 fiancé(e) visa process (the I-129F petition, the in-person meeting requirement, the consular interview, and marrying within 90 days of entry). Practice questions written by the platform from those topics — NOT official USCIS or State Department questions.",
};

export const ASYLUM_SOURCE: InterviewSource = {
  label: "USCIS — Asylum",
  url: "https://www.uscis.gov/humanitarian/refugees-and-asylum/asylum",
  basedOn:
    "Topics USCIS lists for the asylum interview (review of the filed Form I-589 and the applicant's own statement, identity, and the interview-day process). Practice questions written by the platform from those topics — NOT official USCIS questions.",
};

function practice(
  id: string,
  bankId: string,
  question: string,
  source: InterviewSource,
  answerNote?: string
): InterviewQuestion {
  return { id, bankId, kind: "practice", question, source, answerNote };
}

// ---------------------------------------------------------------------------
// K-1 fiancé(e) — PRACTICE questions (platform-written)
// The interview is at a U.S. embassy/consulate. The officer checks the
// relationship is real and matches the approved I-129F.
// ---------------------------------------------------------------------------

export const K1_QUESTIONS: InterviewQuestion[] = [
  practice("k1-01", "k1", "How did you and your fiancé(e) first meet, and when and where was that?", K1_SOURCE, "Answer from your own truth — the story as it really happened, and consistent with what the I-129F says about how you met. Do not use a version someone else gave you."),
  practice("k1-02", "k1", "When did you last meet your fiancé(e) in person, and what did you do together on that visit?", K1_SOURCE, "The K-1 requires an in-person meeting within the 2 years before the I-129F was filed (unless an exception applied). Give the real dates and details, exactly as documented in your I-129F evidence."),
  practice("k1-03", "k1", "How did the proposal happen — who proposed, where, and who was there?", K1_SOURCE, "There is no required kind of proposal. Describe yours as it happened, consistent with any proposal details or photos in your I-129F file."),
  practice("k1-04", "k1", "When and where do you plan to marry after you arrive in the United States?", K1_SOURCE, "You must marry your petitioner within 90 days of entering on the K-1. Share your real plans — a simple, honest plan is fine; do not invent bookings you do not have."),
  practice("k1-05", "k1", "What does your fiancé(e) do for work in the United States, and where do they live?", K1_SOURCE, "Answer what you truly know about your petitioner's job and home, consistent with the I-129F and the I-134 support evidence. If you do not know a detail, say so — do not guess."),
  practice("k1-06", "k1", "How do you and your fiancé(e) stay in touch between visits — how often, and in what language do you speak to each other?", K1_SOURCE, "Answer from your real life together. Your messages and call records in the file should match what you describe."),
  practice("k1-07", "k1", "Have you met your fiancé(e)'s family? Who have you met, and when?", K1_SOURCE, "Name only the people you have really met, as it happened. If you have not met them yet, say that truthfully — many couples have not."),
  practice("k1-08", "k1", "Has your fiancé(e) met your family? What did your family think of the engagement?", K1_SOURCE, "Answer in your own words from your own truth. Stay consistent with any family photos or statements included with the I-129F."),
  practice("k1-09", "k1", "Has either of you been married before? If so, how did that marriage end?", K1_SOURCE, "Both of you must be legally free to marry. Your answer must match the divorce or death certificates in your file — bring the originals."),
  practice("k1-10", "k1", "Have you ever applied for a U.S. visa before, or travelled to the United States? What happened?", K1_SOURCE, "Answer truthfully — the officer already has your visa and travel record. Any earlier refusal or overstay must match what you put on your forms."),
  practice("k1-11", "k1", "Where will you live after you marry, and what are your plans for work or study in the United States?", K1_SOURCE, "Give your real plans, consistent with the address and support information in your I-129F / I-134 file. There is no single right answer."),
  practice("k1-12", "k1", "Is there anything about your relationship or your history that is not in your application that you want to explain?", K1_SOURCE, "If something changed since the I-129F was filed — or something in it is wrong — say so plainly at the interview and correct it. Never hide a fact to stay consistent; correct the record truthfully instead."),
];

// ---------------------------------------------------------------------------
// Asylum — PRACTICE questions (platform-written, protected lane)
// Practice here means ONE thing: consistency with the client's OWN
// filed I-589 and statement. No new legal claims. Never invent facts.
// ---------------------------------------------------------------------------

export const ASYLUM_QUESTIONS: InterviewQuestion[] = [
  practice("asy-01", "asylum", "Walk me through what happened to you, in the order it happened — as you described it in your own filed statement.", ASYLUM_SOURCE, "Use only what is in your own statement. Practise saying YOUR events in YOUR order. Do not add new events, new claims, or details someone else suggested — if it is not in your statement, do not present it as part of your claim."),
  practice("asy-02", "asylum", "What are the key dates in your statement, and can you say them in order?", ASYLUM_SOURCE, "Practise the dates exactly as they appear in your own filed I-589 and statement. If you do not remember a date at the interview, say so truthfully — never invent a date to fill a gap."),
  practice("asy-03", "asylum", "Why do you fear returning to your country? Explain it the way you explained it in your filed statement.", ASYLUM_SOURCE, "Answer only from your own statement, in your own words. This practice does not create new legal claims — it helps you say clearly what you already filed."),
  practice("asy-04", "asylum", "The officer may ask about a detail from your statement — can you explain that part again, in your own words?", ASYLUM_SOURCE, "Stay with what you filed. If a detail in your statement is wrong, tell the officer it is wrong and what the truth is — correcting your own record honestly is different from changing your story."),
  practice("asy-05", "asylum", "What documents did you file with your I-589, and what does each one show?", ASYLUM_SOURCE, "Know the evidence you already filed. Do not describe evidence you did not file, and do not promise documents you do not have."),
  practice("asy-06", "asylum", "Can you confirm your identity — your full name, date of birth, and the identity documents you filed?", ASYLUM_SOURCE, "These answers must match your I-589 and your identity documents exactly. If a name or date is recorded differently on different documents, be ready to explain that truthfully."),
  practice("asy-07", "asylum", "What will you do if the officer asks something you do not remember or do not understand?", ASYLUM_SOURCE, "Say so truthfully: “I do not remember” or “Please repeat the question” are honest answers. Work through your interpreter if you brought one. Never guess and never invent an answer to fill silence."),
  practice("asy-08", "asylum", "What happens on interview day — who will be in the room, and how will the interview run?", ASYLUM_SOURCE, "This is a flow question, not a claim question: you check in, show your interview notice and ID, meet the asylum officer, and answer questions about your filed I-589 with your own interpreter if you brought one. Knowing the flow helps you stay calm enough to answer truthfully."),
];

// ---------------------------------------------------------------------------
// What to bring — K-1 and asylum.
// Same WhatToBringGuide shape as interviewPrep.ts. NOTE: the
// interviewType union in interviewPrep.ts predates these two lanes
// (it lists only N-400 / I-485 / consular), so the honest labels for
// these two guides are set through a cast — the runtime values are
// the true interview names, and the shape (interviewType, source,
// checkFirst, items) is exactly the shared shape.
// ---------------------------------------------------------------------------

export const WHAT_TO_BRING_K1: WhatToBringGuide = {
  interviewType: "K-1 fiancé(e) visa (consular)" as unknown as WhatToBringGuide["interviewType"],
  source: K1_SOURCE,
  checkFirst:
    "Your embassy appointment letter and the embassy's K-1 instructions list exactly what to bring. Read them first — they override this general list, and each embassy has its own medical and document steps.",
  items: [
    { item: "Passport valid for at least 6 months beyond your planned travel", why: "The K-1 visa goes in this passport." },
    { item: "DS-160 confirmation page", why: "The nonimmigrant visa application confirmation for your K-1 interview — bring the printed confirmation page." },
    { item: "Interview appointment letter from the embassy", why: "Entry to the interview, and it lists the embassy's own document steps." },
    { item: "Medical exam results from the embassy's panel physician", why: "The exam is done before the interview with a doctor the embassy names. Follow the embassy's instructions on whether results are sealed or sent directly." },
    { item: "Form I-134 Affidavit of Support from your petitioner + their financial evidence (tax returns / IRS transcripts, pay stubs, employment letter)", why: "Proof your U.S. petitioner can support you, checked against what was filed." },
    { item: "Relationship evidence: photos together, meeting and travel records, messages — organised by date", why: "Proof the relationship is real and that you met in person as the I-129F documented." },
    { item: "Civil documents: birth certificate, police certificates, and divorce / death certificates for any earlier marriages + certified English translations", why: "The officer checks originals. Both of you must be legally free to marry." },
    { item: "Two passport-style photos (2x2) that meet the embassy's photo rules", why: "Required for the visa — bring spares that meet the rules." },
  ],
};

export const WHAT_TO_BRING_ASYLUM: WhatToBringGuide = {
  interviewType: "Asylum interview" as unknown as WhatToBringGuide["interviewType"],
  source: ASYLUM_SOURCE,
  checkFirst:
    "Your asylum interview notice lists exactly what to bring to YOUR interview. Read it first — it overrides this general list.",
  items: [
    { item: "Your asylum interview notice", why: "It is your entry ticket to the interview and names the office, date, and time." },
    { item: "Government-issued photo ID (passport or other identity document)", why: "The office checks that you are the person who filed the I-589." },
    { item: "Your own qualified interpreter, if you need one — you must bring your own interpreter; USCIS does not provide one for asylum interviews", why: "The interpreter must be an adult who is fluent in English and your language and is not your attorney, a witness, or a representative of your country. Do not assume an interpreter will be provided." },
    { item: "A copy of your filed Form I-589 and your full written statement / declaration, exactly as filed", why: "The officer asks about YOUR filed statement. Bring your own copy so you know what it says — practise from it, not from memory alone." },
    { item: "Original identity documents: passport, birth certificate, national ID (plus certified English translations)", why: "Originals back up the copies you filed. Bring what you have; if a document does not exist, be ready to say so truthfully." },
    { item: "Copies of any evidence you already filed with your I-589", why: "Know what is already in your file. Bring copies of what you filed — this list does not ask you to bring new legal claims or new evidence theories; if you believe something new matters, talk to an attorney or DOJ-accredited representative before the interview." },
    { item: "Marriage certificate and birth certificates for a spouse or children included in your case, if they apply", why: "Family members included on the I-589 are documented with these records." },
  ],
};

// ---------------------------------------------------------------------------
// Track model
// ---------------------------------------------------------------------------

export type InterviewTrackId = "green-card" | "n400" | "consular" | "k1" | "asylum";

export interface VideoLessonSlot {
  id: string;
  trackId: InterviewTrackId;
  order: number;
  title: string;
  status: "recording" | "available";
  videoUrl?: string;
}

export const VIDEO_LESSONS_HONEST_LINE =
  "Video lessons are being recorded — your practice questions and checklists are open now.";

export interface InterviewTrack {
  id: InterviewTrackId;
  title: string;
  shortLabel: string;
  howItWorks: { heading: string; body: string }[];
  officerFocus: string[];
  bankIds: string[];
  bringGuide: WhatToBringGuide;
  afterInterview: { heading: string; body: string }[];
  videoLessons: VideoLessonSlot[];
}

function lessons(trackId: InterviewTrackId, fourthTitle: string): VideoLessonSlot[] {
  const titles = [
    "Your interview day, step by step",
    "What the officer is really checking",
    "What to bring and how to lay it out",
    fourthTitle,
  ];
  return titles.map((title, i) => ({
    id: `${trackId}-video-${i + 1}`,
    trackId,
    order: i + 1,
    title,
    status: "recording" as const,
    // No videoUrl — nothing is recorded yet. See VIDEO_LESSONS_HONEST_LINE.
  }));
}

function bringGuideFor(interviewType: WhatToBringGuide["interviewType"]): WhatToBringGuide {
  const guide = WHAT_TO_BRING.find((g) => g.interviewType === interviewType);
  if (!guide) throw new Error(`interviewPrep WHAT_TO_BRING is missing: ${interviewType}`);
  return guide;
}

export const INTERVIEW_TRACKS: InterviewTrack[] = [
  {
    id: "green-card",
    title: "Green Card Interview (I-485 Adjustment of Status)",
    shortLabel: "Green Card",
    howItWorks: [
      {
        heading: "What this interview is",
        body: "A USCIS officer reviews your I-485 with you in person. The officer checks your eligibility for a green card and your admissibility — your entry history, status history, and anything in your record the law asks about. Answer truthfully, answer the question asked, and stay consistent with what you filed.",
      },
      {
        heading: "For marriage cases: the bona fide marriage check",
        body: "If your case is based on marriage, the officer checks that the marriage is bona fide — a real shared life, not a marriage entered into for an immigration benefit. Joint documents (lease, bank statements, bills, tax returns, photos) matter as much as your answers. These are questions officers commonly ask — USCIS publishes no official list of marriage interview questions, so every marriage practice question here is a platform-written practice question, not an official one.",
      },
      {
        heading: "The Stokes interview — separate interviews, compared answers",
        body: "In some marriage cases USCIS conducts a Stokes interview: you and your spouse are interviewed separately, in detail, and your answers are compared. That is not a trick to fear — it is a consistency check. The preparation is the same as always: know your real life together and answer truthfully in your own words. Never rehearse a script together and never invent matching answers — officers compare truthfulness, and a real shared life is consistent on its own.",
      },
      {
        heading: "How to practise",
        body: "Work through the I-485 practice bank, then read your own filed I-485 again before the interview. Correct any honest mistake at the start of the interview, before you are asked. Practice prepares you — it does not guarantee approval, and no one can promise an outcome.",
      },
    ],
    officerFocus: [
      "Identity and how/when you entered the United States",
      "Eligibility for the category you filed under",
      "Admissibility: immigration history, criminal history, and health (sealed I-693)",
      "For marriage cases: a bona fide marriage — shared home, shared money, shared life",
      "Consistency between your answers, your I-485, and your documents",
      "The I-864 sponsor's ability to support you",
    ],
    bankIds: ["i485"],
    bringGuide: bringGuideFor("I-485 adjustment of status"),
    afterInterview: [
      {
        heading: "What happens next",
        body: "The officer may approve on the spot, ask for more evidence (an RFE or a request at the interview), or take the case under review. A case under review is a delay, not a denial. Watch your case status and open every letter the day it arrives.",
      },
      {
        heading: "If you receive a 2-year conditional card",
        body: "If you were married for less than 2 years when your green card is approved, you generally receive a conditional card valid for 2 years. General education only: conditional residents must file Form I-751 in the 90-day window before the card expires to remove the conditions. Put that window on your calendar the day the card arrives — missing it puts the status at risk. This is general information, not advice about your case.",
      },
      {
        heading: "Keep your address current",
        body: "File Form AR-11 whenever you move, and keep copies of everything you filed and everything USCIS sends you.",
      },
    ],
    videoLessons: lessons("green-card", "Marriage interviews and the Stokes interview, explained honestly"),
  },
  {
    id: "n400",
    title: "Citizenship Interview (N-400 Naturalization)",
    shortLabel: "Citizenship (N-400)",
    howItWorks: [
      {
        heading: "Three parts, one appointment",
        body: "The naturalization interview has three parts: the officer reviews your N-400 with you question by question, then tests your English (speaking, reading, and writing), then gives the civics test. Your civics practice lives in the portal's civics bank, wired separately from this track — this track covers the personal interview and the test day itself.",
      },
      {
        heading: "The officer reviews YOUR N-400 answers",
        body: "Expect questions about what you put on your own application: your trips outside the United States, your taxes and whether you filed as a resident, Selective Service registration if it applies to you, and the good moral character questions — arrests, debts, support, and truthful answers throughout. Practise by reading your own filed N-400, not by memorising someone else's answers.",
      },
      {
        heading: "The English test parts",
        body: "Speaking is judged from the interview itself. Reading: you read a short sentence aloud correctly. Writing: you write a short sentence the officer dictates. If you believe you qualify for an exemption or accommodation, that is checked from your application and medical certification — raise it from what you filed, not as a surprise on the day.",
      },
      {
        heading: "How to practise",
        body: "Use the personal practice bank here for the application review, and the separate civics bank for the 100 official civics questions. Answer truthfully and stay consistent with what you filed. Practice helps you feel ready — no one can promise an outcome.",
      },
    ],
    officerFocus: [
      "Your own N-400 answers: address, work, trips, and marital history",
      "Taxes: filed every year, filed as a resident",
      "Selective Service registration, where it applies",
      "Good moral character: arrests, court cases, debts, child support",
      "English: speaking, reading one sentence, writing one sentence",
      "Civics: up to 10 questions from the official list of 100 — 6 correct to pass",
    ],
    bankIds: ["n400-personal"],
    bringGuide: bringGuideFor("N-400 naturalization"),
    afterInterview: [
      {
        heading: "The decision and the oath",
        body: "The officer may grant, continue (ask for more evidence or a re-test on the parts not passed), or deny. If you do not pass the English or civics test, you generally get a second chance on the failed parts at a later appointment. Approval leads to the oath ceremony — sometimes the same day, often scheduled later.",
      },
      {
        heading: "If your case is continued",
        body: "A continuation letter tells you exactly what is missing and by when. Treat that deadline as fixed, send what was asked for, and keep your copy and proof of mailing.",
      },
    ],
    videoLessons: lessons("n400", "The English and civics tests, part by part"),
  },
  {
    id: "consular",
    title: "Consular Interview (Immigrant Visa at an Embassy)",
    shortLabel: "Consular",
    howItWorks: [
      {
        heading: "From NVC to the embassy",
        body: "After your petition is approved, your case goes to the National Visa Center (NVC). You submit the DS-260 and your civil and financial documents, NVC reviews them, and when your case is documentarily complete and a visa number is available, NVC schedules your interview at the U.S. embassy or consulate in your country. Keep your contact details current with NVC the whole time.",
      },
      {
        heading: "The medical exam comes before the interview",
        body: "Your medical exam is done by the panel physician the embassy names — not your own doctor — usually before interview day. Follow the embassy's instructions for your country; results are often sent straight to the embassy.",
      },
      {
        heading: "Interview day",
        body: "The consular officer checks your petition, your DS-260, your civil documents, your medical results, and your sponsor's I-864 support. The officer already has your file — answer truthfully, answer the question asked, and stay consistent with what you filed and uploaded.",
      },
      {
        heading: "Administrative processing — the honest explainer",
        body: "Some cases are refused under section 221(g) and placed in administrative processing after the interview. That means the embassy needs more information, a missing document, or further checks before it can decide — it is not the same as a final denial, but no timeline can be promised: administrative processing takes weeks for some cases and much longer for others, and neither we nor the embassy can give you a guaranteed date. Your case stays at the embassy while it is pending. Check your case status on CEAC (the Consular Electronic Application Center), respond quickly if the embassy asks for a document, and do not make travel plans or quit a job based on a date no one has given you.",
      },
    ],
    officerFocus: [
      "Your relationship to the petitioner, exactly as approved and as filed on the DS-260",
      "Civil documents: originals that match what was uploaded to CEAC",
      "The sponsor's I-864 and financial evidence",
      "Medical exam completed with the panel physician",
      "Travel, visa, arrest, and immigration history — answered truthfully",
      "Whether a visa number is current for your category",
    ],
    bankIds: ["consular"],
    bringGuide: bringGuideFor("Consular (immigrant visa)"),
    afterInterview: [
      {
        heading: "If the visa is approved",
        body: "The embassy keeps your passport to print the visa and returns it by the delivery method for your country. Check every detail on the visa when it arrives and follow the instructions about the immigrant fee and your travel window.",
      },
      {
        heading: "If your case goes into administrative processing",
        body: "You will usually receive a 221(g) letter saying what is needed or that the case needs further processing. Send exactly what is asked for, keep copies and proof of delivery, and track the case on CEAC. No one can promise how long it will take.",
      },
    ],
    videoLessons: lessons("consular", "Administrative processing and 221(g), without the myths"),
  },
  {
    id: "k1",
    title: "K-1 Fiancé(e) Visa Interview",
    shortLabel: "K-1 Fiancé(e)",
    howItWorks: [
      {
        heading: "Where the K-1 interview happens",
        body: "The K-1 interview is a consular interview at the U.S. embassy or consulate in the fiancé(e)'s country, based on the approved I-129F petition. Much of the consular track applies here too — medical exam with the panel physician, original civil documents, and your sponsor's support evidence (Form I-134 for K-1 cases).",
      },
      {
        heading: "What the officer checks",
        body: "The officer checks that the relationship is real, that you met in person as the I-129F documented, that both of you are legally free to marry, and that you truly intend to marry after arrival. Practise from your own truth: how you met, your visits, the proposal, your wedding plans, and your petitioner's work and life — always consistent with the I-129F.",
      },
      {
        heading: "How to practise",
        body: "Start with the K-1 practice bank — it is the primary bank for this track — and use the consular bank for the general embassy-interview questions. Every question is a platform-written practice question from USCIS- and State-listed topics, not an official question. Answer truthfully; never rehearse a false story.",
      },
    ],
    officerFocus: [
      "A real relationship: how you met, your time together, your communication",
      "The in-person meeting documented in the I-129F",
      "Your petitioner's life and work in the United States",
      "Both partners legally free to marry (earlier marriages ended)",
      "A genuine intent to marry within 90 days of entry",
      "Form I-134 support evidence from the petitioner",
    ],
    bankIds: ["k1", "consular"],
    bringGuide: WHAT_TO_BRING_K1,
    afterInterview: [
      {
        heading: "The 90-day clock starts at entry",
        body: "The K-1 visa lets you enter the United States to marry your petitioner — and the clock is strict: you must marry the petitioner who filed the I-129F within 90 days of your entry. Not a different person, and not after the 90 days. Plan the wedding for well inside the window, not at its edge.",
      },
      {
        heading: "After the wedding: file the I-485",
        body: "Marrying within the 90 days does not by itself give you a green card. After the wedding, you file Form I-485 to adjust status, with the marriage certificate and the supporting evidence. Until that is approved, keep every document from the K-1 process — you will need the same records again.",
      },
      {
        heading: "If the visa needs more processing",
        body: "Like other consular cases, a K-1 case can be placed in administrative processing under 221(g). No timeline can be promised; check CEAC and respond quickly to anything the embassy requests.",
      },
    ],
    videoLessons: lessons("k1", "The 90-day clock: entry, wedding, and the I-485"),
  },
  {
    id: "asylum",
    title: "Asylum Interview (Form I-589) — Protected Lane",
    shortLabel: "Asylum",
    howItWorks: [
      {
        heading: "Protected-lane posture — read this first",
        body: "Asylum practice here has one job: helping you present YOUR OWN filed case clearly and consistently. It does not create new legal claims, it does not add facts, and it never scripts answers. You practise only from your own filed I-589 and your own statement. If you believe something important is missing from your filing, stop and talk to a licensed immigration attorney or a DOJ-accredited representative before the interview — do not try to practise your way around it.",
      },
      {
        heading: "Interview-day walkthrough",
        body: "You arrive at the asylum office named on your notice, check in with your interview notice and government ID, and wait to be called. The asylum officer interviews you about your filed I-589 and statement — who you are, what happened, and why you fear return — and may ask you to explain parts of your statement in more detail. Answer truthfully, answer the question asked, and use only what is in your own statement. If you do not remember something, say so truthfully. If you do not understand a question, ask for it to be repeated.",
      },
      {
        heading: "The interpreter rule — bring your own",
        body: "If you need an interpreter, you must bring your own qualified interpreter to the asylum interview — USCIS does not provide an interpreter for asylum interviews. Your interpreter must be an adult, fluent in English and your language, and must not be your attorney of record, a witness in your case, or a representative or employee of your country. Arrange your interpreter early; arriving without one when you need one can delay your interview.",
      },
      {
        heading: "No new claims at the interview",
        body: "Consistency with your filed statement is the whole frame. The interview is where the officer tests the case you already filed — it is not the place to introduce new legal claims or new events. Practise the order and dates of your own statement until you can tell it clearly, in your own words, exactly as filed.",
      },
    ],
    officerFocus: [
      "Your identity and the documents you filed",
      "Consistency between your answers and your filed I-589 and statement",
      "The events in your own statement: what happened, in what order, on what dates",
      "Why you fear return — as you stated it in your own filing",
      "The evidence you already filed, and what each item shows",
    ],
    bankIds: ["asylum"],
    bringGuide: WHAT_TO_BRING_ASYLUM,
    afterInterview: [
      {
        heading: "How the decision usually comes",
        body: "Asylum interview decisions are usually delivered by mail or by returning to the asylum office to pick up the decision, as your office instructs — many applicants do not receive a decision on the interview day itself. Open every letter the day it arrives and keep your address current with USCIS so the decision reaches you.",
      },
      {
        heading: "Possible outcomes, stated plainly",
        body: "The office may grant asylum, or refer the case to an immigration judge if it does not grant it. A referral is not the end of your case — it moves to a different decision-maker, and deadlines and hearing notices become critical. If you receive a referral or any notice you do not understand, take it to a licensed immigration attorney or DOJ-accredited representative promptly. No one can promise an outcome, and this track is education, not legal advice.",
      },
    ],
    videoLessons: lessons("asylum", "Your statement, in your own words: practising consistency"),
  },
];

// ---------------------------------------------------------------------------
// Which track fits a case, from its form codes.
// Order matters: an asylum case is decided first (protected lane),
// then N-400, then K-1 (an I-129F case also carries a DS-160, which
// must NOT send it to the general consular track), then I-485, then
// DS-260 consular.
// ---------------------------------------------------------------------------

function normaliseForm(form: string): string {
  let s = form.trim().toUpperCase().replace(/\s+/g, "");
  if (s.startsWith("FORM")) s = s.slice(4);
  return s;
}

export function trackForCase(forms: string[]): InterviewTrackId | null {
  if (!Array.isArray(forms)) return null;
  const set = new Set(forms.map(normaliseForm));
  if (set.has("I-589")) return "asylum";
  if (set.has("N-400")) return "n400";
  if (set.has("I-129F")) return "k1";
  if (set.has("I-485")) return "green-card";
  if (set.has("DS-260")) return "consular";
  return null;
}

// ---------------------------------------------------------------------------
// Personal practice prompts — point the client at THEIR OWN filed
// answers. This function never invents client facts: no names, no
// dates, no places — only references to the client's own forms.
// ---------------------------------------------------------------------------

const PERSONAL_PROMPTS: Record<string, { prompt: string; why: string }[]> = {
  "I-130": [
    {
      prompt: "Practise explaining your relationship to the person you petitioned for, using the relationship facts exactly as you listed them on your I-130.",
      why: "The officer compares what you say with the petition you filed — your own filed answers are the source.",
    },
    {
      prompt: "Practise saying the address history and marital history exactly as you listed them on your I-130.",
      why: "Addresses and earlier marriages are checked against your filed petition and your civil documents.",
    },
  ],
  "I-485": [
    {
      prompt: "The officer will ask about the dates you listed in Part 3 of your I-485 — practise saying them exactly as filed.",
      why: "Your entry and history dates must match your own filed application and your records.",
    },
    {
      prompt: "Practise the address and employment history exactly as you listed them on your I-485.",
      why: "The officer reviews your application line by line; consistency with what you filed is what is being checked.",
    },
    {
      prompt: "Go through the eligibility questions on your own I-485 and practise answering each one truthfully, the same way you answered it on the form.",
      why: "If an answer on your form is wrong, the time to correct it is at the start of the interview — know your own answers first.",
    },
  ],
  "N-400": [
    {
      prompt: "Practise listing every trip outside the United States exactly as you listed it on your N-400 — practise saying them exactly as filed.",
      why: "Trips are checked against your application and your passports for continuous residence.",
    },
    {
      prompt: "Practise your employment and address history for the period covered by your N-400, exactly as you wrote it on your application.",
      why: "The officer reviews your own N-400 answers with you — your filed answers are the study guide.",
    },
    {
      prompt: "Practise answering the tax questions the way you answered them on your N-400, and know which of your filed returns you can show if asked.",
      why: "Filing taxes as a resident is part of good moral character, and the officer works from your own filed answers.",
    },
  ],
  "DS-260": [
    {
      prompt: "Practise the address, work, and travel answers exactly as you submitted them on your DS-260.",
      why: "The consular officer has your DS-260 in front of them — your answers must match what you submitted.",
    },
    {
      prompt: "Practise explaining your family information — spouse, children, and relatives — exactly as you listed it on your DS-260.",
      why: "Family details are checked against your civil documents and your petition.",
    },
  ],
  "I-129F": [
    {
      prompt: "Practise telling how you met your fiancé(e), in your own words, exactly as the meeting was described in your I-129F.",
      why: "The officer checks the relationship story against the petition you filed — consistency with your own filing is the test.",
    },
    {
      prompt: "Practise the dates and places of your in-person meetings exactly as you listed and documented them in your I-129F.",
      why: "The in-person meeting is a core K-1 requirement, and your evidence and your answers must line up.",
    },
    {
      prompt: "Practise describing your wedding plans the way you stated your intent to marry in your I-129F.",
      why: "Your stated intent — to marry within the required window after entry — is part of what you filed and what the officer reviews.",
    },
  ],
  "I-589": [
    {
      prompt: "Practise telling the events in your own filed statement, in the order you wrote them — use only what is in your own statement.",
      why: "Protected lane: the officer tests consistency with your filed I-589. Nothing new is added in practice.",
    },
    {
      prompt: "Practise the dates from your own statement, exactly as filed. If you reach a date you do not remember, practise saying so truthfully instead of filling the gap.",
      why: "Never invent facts. An honest “I do not remember” protects your credibility; an invented date harms it.",
    },
    {
      prompt: "Practise explaining why you fear return, using only the reasons you gave in your own filed I-589 and statement.",
      why: "This is your own claim, in your own words, as filed — practice adds no new legal claims.",
    },
  ],
};

export function personalPracticePrompts(
  forms: string[]
): { formCode: string; prompt: string; why: string }[] {
  if (!Array.isArray(forms)) return [];
  const out: { formCode: string; prompt: string; why: string }[] = [];
  const seen = new Set<string>();
  for (const raw of forms) {
    const code = normaliseForm(raw);
    if (seen.has(code)) continue;
    seen.add(code);
    const prompts = PERSONAL_PROMPTS[code];
    if (!prompts) continue;
    for (const p of prompts) out.push({ formCode: code, prompt: p.prompt, why: p.why });
  }
  return out;
}
