// The Honest Difficulty Grader — the engine of the DIY Confidence
// Door (/do-it-yourself), Dec 12, 2026, founder mandate.
//
// WHAT IT GRADES: how hard and how dangerous it is for THIS visitor
// to file THIS form themselves. It never grades whether a person
// is eligible or ineligible for a benefit — that is a legal
// decision, and no rule in this file makes it. Every question,
// trap, and danger below traces to a fact already verified and
// stated somewhere else in this repo; the `source` field on each
// rule names that home. No risk rule is invented here.
//
// THE THREE GRADES:
//   GREEN  — "You can do this yourself."
//   YELLOW — "You can do it yourself — with one trap to respect."
//   RED    — "This one carries legal danger."
// RED is a warning, not a lock (the unlock rule, Dec 3, 2026): DIY
// stays open on every form, and the result says so. What RED
// changes is the order of the doors: attorney / DOJ first.
//
// PRIVACY: answers live in the page that asks them. Nothing in
// this lib — and nothing in the component that renders it — saves,
// sends, or stores an answer anywhere.
//
// PROTECTED LANE: VAWA / T / U safety content is free and ungated
// and is never graded here at all — the door routes those cases to
// /safety and the attorney / DOJ door first. Asylum (I-589) is
// graded by its OWN filing guide's rules only (its guide carries
// the platform's red-flag posture), never by the shared screen:
// the shared screen's unlawful-entry question, for example, would
// grade nearly every asylum seeker RED for the very fact asylum
// exists to answer, and the I-589 guide does not state that rule.

export type DiyGrade = "green" | "yellow" | "red";
export type GraderAnswer = "yes" | "no";

export interface GraderQuestion {
  id: string;
  text: string;
  kind: "danger" | "trap";
  /** The answer that triggers this rule. */
  firesOn: GraderAnswer;
  /** The danger or trap, named in plain language. */
  headline: string;
  explanation: string;
  /** Where in this repo the underlying fact is verified/stated. */
  source: string;
}

export interface FormGrader {
  formCode: string;
  formName: string;
  /** The grade before any answer: green everywhere except I-589. */
  baseline: DiyGrade;
  /** Why the baseline is not green (I-589 only). */
  baselineNote?: string;
  questions: GraderQuestion[];
  /** An honest extra fact shown when the grade is GREEN. */
  greenNote?: string;
  /** Facts shown with every grade for this form. */
  standingNotes: string[];
  /** Practice Studio lesson ids that rehearse this form, if any. */
  practiceLessonIds: string[];
  /** True for I-589: the result leads with the protected-lane
   *  safety block (safety first, attorney / DOJ door first). */
  protectedLane: boolean;
}

export interface GraderResult {
  grade: DiyGrade;
  dangers: GraderQuestion[];
  traps: GraderQuestion[];
}

// ---------------------------------------------------------------------------
// The shared danger screen — the platform's own standing red-flag
// list. Stated in src/lib/interviewReminders.ts ("If any of these
// apply to you — a criminal history, a prior denial, time in the
// United States without status, a fraud concern, or a
// deportation/removal order — stop and talk to a licensed
// immigration attorney or a DOJ-accredited representative") and in
// src/lib/qualifierHandoff.ts, whose red-flag ids (deportation,
// arrest, unlawful_entry) route a visitor to the verified attorney
// / DOJ directory instead of a preparer.
// ---------------------------------------------------------------------------

const DANGER_REMOVAL: GraderQuestion = {
  id: "danger-removal",
  text: "Are you in removal (deportation) proceedings right now, or has an immigration judge or USCIS ever ordered you removed or deported?",
  kind: "danger",
  firesOn: "yes",
  headline: "A removal case or order changes everything",
  explanation:
    "When a removal case or order exists, the court and the order control what can be filed, and where. Filing the wrong form — or filing in the wrong place — can hurt you. This platform's standing rule: a removal order or open proceedings means stop and talk to a licensed attorney or a DOJ-accredited representative first.",
  source: "src/lib/interviewReminders.ts; src/lib/qualifierHandoff.ts (red flag: deportation)",
};

const DANGER_ARREST: GraderQuestion = {
  id: "danger-arrest",
  text: "Have you ever been arrested, charged, or convicted of a crime, in any country?",
  kind: "danger",
  firesOn: "yes",
  headline: "A criminal history is a legal question",
  explanation:
    "Whether an arrest or conviction affects an immigration filing depends on the exact charge and its outcome — a legal judgment a checklist cannot make. This platform's standing rule routes arrests and criminal charges to an attorney or DOJ-accredited representative first.",
  source: "src/lib/qualifierHandoff.ts (red flag: arrest); src/lib/interviewReminders.ts (criminal history)",
};

const DANGER_FRAUD_DENIAL: GraderQuestion = {
  id: "danger-fraud-denial",
  text: "Has USCIS ever denied an application or petition in this case — or is there any concern about fraud, misrepresentation, or a false document anywhere in the history?",
  kind: "danger",
  firesOn: "yes",
  headline: "A prior denial or a fraud concern is a legal question",
  explanation:
    "A past denial, or any fraud concern, changes what a new filing must answer — and a wrong answer can make things worse. This platform's standing rule: prior denials and fraud concerns go to an attorney or DOJ-accredited representative first.",
  source: "src/lib/interviewReminders.ts (a prior denial; a fraud concern)",
};

// ---------------------------------------------------------------------------
// Form I-90 — Application to Replace Permanent Resident Card.
// Facts: src/lib/uscisFilingGuides.ts (I-90 guide warning);
// src/lib/ownerCheatsheet.ts ("Do not use I-90 if removal
// proceedings or certain criminal issues exist — route to Attorney
// / DOJ first"); src/lib/formPages.ts (I-90 deadline chip).
// ---------------------------------------------------------------------------

const I90: FormGrader = {
  formCode: "I-90",
  formName: "Replace or renew a green card",
  baseline: "green",
  questions: [
    {
      id: "i90-conditional",
      text: "Is the card you are replacing a 2-year CONDITIONAL green card (for example, you received it through a marriage that was under two years old)?",
      kind: "trap",
      firesOn: "yes",
      headline: "Wrong form — conditional residents file I-751, not I-90",
      explanation:
        "The rule is stated in our verified I-90 filing guide: never file Form I-90 if you are a conditional resident — file Form I-751. The I-751 runs on a strict 90-day window before the conditional card expires, so the date matters as much as the form. Your form is the I-751 — and you can still file it yourself.",
      source: "src/lib/uscisFilingGuides.ts (I-90 warning); src/lib/formPages.ts (I-751 90-day window)",
    },
    DANGER_REMOVAL,
    DANGER_ARREST,
  ],
  greenNote:
    "Your status does not expire — your card does, and an expired card can cost you a job, a license, or a trip. There is no filing-deadline panic on this form; there is only the cost of carrying a dead card.",
  standingNotes: [],
  practiceLessonIds: ["i-90-online", "i-90-paper"],
  protectedLane: false,
};

// ---------------------------------------------------------------------------
// Form I-765 — Application for Employment Authorization.
// Facts: src/lib/practiceStudio.ts (I-765 lessons: the category is
// the case; a wrong category is the single most common mistake; the
// (c)(8) clock); src/lib/uscisFilingGuides.ts (I-765 edition
// warning); src/lib/uscisTools.ts (the 180-day asylum EAD clock).
// ---------------------------------------------------------------------------

const I765: FormGrader = {
  formCode: "I-765",
  formName: "Work permit",
  baseline: "green",
  questions: [
    {
      id: "i765-category",
      text: "Do you already know your eligibility category — the code that goes in Item 27, like (c)(9), (c)(8), (a)(12), or (c)(3)?",
      kind: "trap",
      firesOn: "no",
      headline: "The category choice — the single most common I-765 mistake",
      explanation:
        "Your category decides your fee, your evidence, and where a paper form is mailed — a wrong category makes everything downstream wrong. If you are not sure which category is yours, that is a legal question a preparer cannot decide for you; an attorney or DOJ-accredited representative can. The practice lesson teaches the common categories before you choose.",
      source: "src/lib/practiceStudio.ts (I-765 lessons, online and paper)",
    },
    {
      id: "i765-asylum-clock",
      text: "Is this work permit based on a pending asylum application — category (c)(8)?",
      kind: "trap",
      firesOn: "yes",
      headline: "The asylum clock — 150 days to file, 180 days to be eligible",
      explanation:
        "You may file the I-765 only after your asylum application has been pending 150 days, and USCIS cannot grant the permit until 180 days — and delays you cause can stop the clock. An I-765 filed too early can be rejected. Count from the day your complete asylum application was filed.",
      source: "src/lib/uscisTools.ts (the 180-day asylum EAD clock); src/lib/practiceStudio.ts (I-765 lessons)",
    },
    {
      id: "i765-paper-edition",
      text: "Will you file on paper instead of online?",
      kind: "trap",
      firesOn: "yes",
      headline: "The edition rule — only the 08/21/25 edition is accepted",
      explanation:
        "Our verified I-765 filing guide states it plainly: the 09/15/26 edition of Form I-765 is NOT accepted — use the 08/21/25 edition. Check the date at the bottom of the form before you write anything, and write your category in Item 27 one character per box — that single item routes your fee, your evidence, and your decision.",
      source: "src/lib/uscisFilingGuides.ts (I-765 warning); src/lib/practiceStudio.ts (I-765 paper lesson)",
    },
    DANGER_REMOVAL,
    DANGER_ARREST,
    DANGER_FRAUD_DENIAL,
  ],
  standingNotes: [],
  practiceLessonIds: ["i-765-online", "i-765-paper"],
  protectedLane: false,
};

// ---------------------------------------------------------------------------
// Form N-400 — Application for Naturalization.
// Facts: src/lib/uscisFilingGuides.ts (N-400 guide: the 90-day
// window, trips over 6 months, reduced fee / fee waiver = paper
// only); src/lib/formPages.ts (N-400 deadline chip);
// src/lib/civicsBanks.ts (which civics test, by filing date);
// src/lib/interviewPrep.ts (good moral character teaching).
// ---------------------------------------------------------------------------

const N400: FormGrader = {
  formCode: "N-400",
  formName: "Citizenship (naturalization)",
  baseline: "green",
  questions: [
    {
      id: "n400-early-window",
      text: "Are you planning to file early — inside the 90 days BEFORE you complete your 3 or 5 years of continuous residence?",
      kind: "trap",
      firesOn: "yes",
      headline: "The 90-day early window — the date math is the trap",
      explanation:
        "You can file up to 90 days before you complete the required continuous residence — and not one day earlier. Count the days twice before you file: a filing that lands too early can be denied, and the fee is paid again to refile.",
      source: "src/lib/formPages.ts (N-400 deadline chip); src/lib/uscisFilingGuides.ts (N-400 guide)",
    },
    {
      id: "n400-long-trip",
      text: "Have you taken any single trip outside the United States that lasted more than 6 months?",
      kind: "trap",
      firesOn: "yes",
      headline: "A long trip can break continuous residence",
      explanation:
        "Our N-400 filing guide says it in USCIS's own terms: long trips can break continuous residence — tell your preparer or attorney. Whether your residence survived the trip is a judgment call. Get it checked before you file, not after a denial — our Review, or an attorney, can look at the dates with you.",
      source: "src/lib/uscisFilingGuides.ts (N-400 guide)",
    },
    {
      id: "n400-fee-paper",
      text: "Will you ask USCIS for a reduced fee, or a full fee waiver with Form I-912?",
      kind: "trap",
      firesOn: "yes",
      headline: "Fee help means paper — online filing is not available for it",
      explanation:
        "Reduced-fee and fee-waiver naturalization applications must be filed on paper — online filing is not available for them. File the paper packet with Form I-912 on top, or the fee help cannot be attached to your case.",
      source: "src/lib/uscisFilingGuides.ts (N-400 guide)",
    },
    DANGER_REMOVAL,
    DANGER_ARREST,
    DANGER_FRAUD_DENIAL,
  ],
  standingNotes: [
    "Which civics test you take depends on your filing date: an N-400 filed on or after October 20, 2025 takes the 2025 test — 128 questions to study, the officer asks up to 20, you need 12 right. Filed before that date, the 2008 test — 100 questions, up to 10 asked, 6 right. Our Interview School practices both, from your own application.",
  ],
  practiceLessonIds: [],
  protectedLane: false,
};

// ---------------------------------------------------------------------------
// Form I-130 — Petition for Alien Relative.
// Facts: src/lib/uscisFilingGuides.ts (I-130 guide: inside vs.
// outside the U.S.; answer only ONE of Questions 61/62);
// src/lib/qualifierHandoff.ts + src/lib/interviewReminders.ts
// (the standing red-flag screen).
// ---------------------------------------------------------------------------

const I130: FormGrader = {
  formCode: "I-130",
  formName: "Petition for a family member",
  baseline: "green",
  questions: [
    {
      id: "i130-6162",
      text: "Do you know which ONE of Part 4's two questions — Question 61 or Question 62 — applies to your relative's case?",
      kind: "trap",
      firesOn: "no",
      headline: "Questions 61 and 62 — answer only ONE of them",
      explanation:
        "Answering both can delay the petition. Which one is yours depends on where your relative will finish the case: inside the United States, where adjustment of status may follow — or outside, where the case goes through consular processing at the National Visa Center (NVC). The filing guide walks both roads before you choose.",
      source: "src/lib/uscisFilingGuides.ts (I-130 guide)",
    },
    {
      id: "i130-beneficiary-removal",
      text: "Is the relative you are petitioning for in removal proceedings now, or have they ever been ordered removed or deported?",
      kind: "danger",
      firesOn: "yes",
      headline: "Your relative's removal history changes the road",
      explanation:
        "A removal case or order changes where the case is decided and what can safely be filed next. The petition is only the first step of this road — get an attorney or DOJ-accredited representative to map the whole road before the first step goes in.",
      source: "src/lib/qualifierHandoff.ts (red flag: deportation); src/lib/interviewReminders.ts",
    },
    DANGER_FRAUD_DENIAL,
  ],
  standingNotes: [],
  practiceLessonIds: [],
  protectedLane: false,
};

// ---------------------------------------------------------------------------
// Form I-485 — Application to Adjust Status.
// Facts: src/lib/uscisFilingGuides.ts (I-485 guide: a visa must be
// immediately available or USCIS will reject; Form I-693 must be
// submitted WITH the I-485; the I-131 guide's unlawful-presence
// travel warning); src/lib/qualifierHandoff.ts (red flag:
// unlawful_entry); src/lib/interviewReminders.ts.
// ---------------------------------------------------------------------------

const I485: FormGrader = {
  formCode: "I-485",
  formName: "Green card from inside the United States (adjustment of status)",
  baseline: "green",
  questions: [
    {
      id: "i485-visa-available",
      text: "Have you confirmed — on the current Visa Bulletin — that a visa is immediately available for your category?",
      kind: "trap",
      firesOn: "no",
      headline: "No available visa, no filing — USCIS will reject it",
      explanation:
        "Our I-485 filing guide: a visa must be immediately available or USCIS will reject the application. Check the Visa Bulletin for your category before anything is mailed — our free Visa Bulletin checker walks you through reading it.",
      source: "src/lib/uscisFilingGuides.ts (I-485 guide)",
    },
    {
      id: "i485-i693",
      text: "Will the sealed medical exam (Form I-693) travel in the same packet as your I-485?",
      kind: "trap",
      firesOn: "no",
      headline: "The medical exam must ride WITH the I-485",
      explanation:
        "You must submit Form I-693 with Form I-485 or USCIS may reject your application. The exam must be performed by a USCIS-designated civil surgeon — our Official USCIS Tools page links the government's own doctor locator.",
      source: "src/lib/uscisFilingGuides.ts (I-485 warning)",
    },
    {
      id: "i485-unlawful-presence",
      text: "Have you spent time in the United States without legal status, or entered without inspection?",
      kind: "danger",
      firesOn: "yes",
      headline: "Time without status is the legal heart of adjustment",
      explanation:
        "Whether a period without status bars adjustment of status is a legal question, with exceptions a checklist cannot decide — and leaving the United States at the wrong moment can trigger bars of its own. This does NOT mean you cannot adjust; it means the answer depends on legal details. An attorney or DOJ-accredited representative goes first.",
      source: "src/lib/qualifierHandoff.ts (red flag: unlawful_entry); src/lib/interviewReminders.ts; src/lib/uscisFilingGuides.ts (I-131 guide)",
    },
    DANGER_REMOVAL,
    DANGER_ARREST,
    DANGER_FRAUD_DENIAL,
  ],
  standingNotes: [],
  practiceLessonIds: [],
  protectedLane: false,
};

// ---------------------------------------------------------------------------
// Form I-589 — Application for Asylum and Withholding of Removal.
// Graded by its OWN guide only (see the protected-lane note at the
// top of this file). Facts: src/lib/uscisFilingGuides.ts (I-589
// guide: the 1-year rule, INA 208(a)(2)(B); proceedings cases
// usually file with the immigration court; final-action cases;
// asylum is a red-flag case type, attorney / DOJ strongly
// recommended); src/lib/bundlePages.ts (asylum why-copy: the
// personal statement is where cases are won or lost).
// Baseline is YELLOW: this form never grades green here.
// ---------------------------------------------------------------------------

const I589: FormGrader = {
  formCode: "I-589",
  formName: "Asylum",
  baseline: "yellow",
  baselineNote:
    "Asylum never grades green here. Our own filing guide calls asylum a red-flag case type where an attorney or DOJ-accredited representative is strongly recommended: the personal statement is where cases are won or lost, and the deadline below is unforgiving. Filing yourself stays open — it is your right — but it never opens without this warning.",
  questions: [
    {
      id: "i589-deadline",
      text: "Did you last arrive in the United States more than 1 year ago?",
      kind: "danger",
      firesOn: "yes",
      headline: "The 1-year deadline has passed",
      explanation:
        "Asylum generally must be filed within 1 year of your last arrival in the United States (INA 208(a)(2)(B)). If the year has passed, get an attorney before you file — there are narrow exceptions for changed or extraordinary circumstances, and only an attorney can judge whether one fits you.",
      source: "src/lib/uscisFilingGuides.ts (I-589 guide warning)",
    },
    {
      id: "i589-proceedings",
      text: "Are you currently in removal proceedings before an immigration judge?",
      kind: "danger",
      firesOn: "yes",
      headline: "Your case usually belongs to the immigration court",
      explanation:
        "If you are in proceedings, you usually file with the immigration court (EOIR), not USCIS — call the EOIR hotline at 800-898-7180 to check where your case is. (Exception: unaccompanied children file with USCIS even in proceedings.) Filing in the wrong place can cost you the deadline — an attorney or DOJ-accredited representative goes first.",
      source: "src/lib/uscisFilingGuides.ts (I-589 guide)",
    },
    {
      id: "i589-final-action",
      text: "Has an asylum case of yours already been decided — by USCIS or by the immigration court?",
      kind: "trap",
      firesOn: "yes",
      headline: "A decided case follows special filing rules",
      explanation:
        "Final-action cases — already decided by USCIS or the immigration court — file by mail to the lockbox under special rules. Get the routing checked before anything is mailed; the wrong address can cost you the deadline.",
      source: "src/lib/uscisFilingGuides.ts (I-589 guide)",
    },
  ],
  standingNotes: [],
  practiceLessonIds: [],
  protectedLane: true,
};

// ---------------------------------------------------------------------------

export const FORM_GRADERS: FormGrader[] = [I90, I765, N400, I130, I485, I589];

export function getFormGrader(formCode: string): FormGrader | null {
  return FORM_GRADERS.find((g) => g.formCode === formCode) ?? null;
}

/** Forms with a real page but no grader yet — the door shows the
 *  honest "grader coming" line for these, never a fake grade.
 *  Protected-lane forms (I-918, I-914, I-360) are NOT listed here:
 *  they are never graded — the door routes them to safety and the
 *  attorney / DOJ door. */
export const GRADER_COMING_FORM_CODES: string[] = [
  "I-751",
  "I-131",
  "I-539",
  "I-129F",
  "I-821",
  "I-601A",
];

/**
 * Grade a completed set of answers. Pure: no I/O, no storage.
 * RED if any danger fired; else YELLOW if any trap fired or the
 * form's baseline is yellow; else GREEN.
 */
export function gradeAnswers(
  form: FormGrader,
  answers: Record<string, GraderAnswer>,
): GraderResult {
  const dangers = form.questions.filter(
    (q) => q.kind === "danger" && answers[q.id] === q.firesOn,
  );
  const traps = form.questions.filter(
    (q) => q.kind === "trap" && answers[q.id] === q.firesOn,
  );
  const grade: DiyGrade =
    dangers.length > 0
      ? "red"
      : traps.length > 0 || form.baseline === "yellow"
        ? "yellow"
        : "green";
  return { grade, dangers, traps };
}

export const GRADE_HEADLINES: Record<DiyGrade, string> = {
  green: "You can do this yourself.",
  yellow: "You can do it yourself — with one trap to respect.",
  red: "This one carries legal danger.",
};
