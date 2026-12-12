// Practice Filing Studio — data (Dec 12, 2026, founder mandate).
//
// WHAT THIS IS: NIPTEI's own training environment. It mirrors the
// STEP SHAPE of the real USCIS online filing flow (sign in → form
// sections → upload → review → sign → pay → confirmation) and of
// the paper forms (Part by Part), rebuilt as NIPTEI training
// screens so a client can rehearse the whole filing before they
// touch the real thing — and so the Guided DIY teaching videos can
// be recorded from these screens without ever touching USCIS.
//
// HARD BOUNDARIES (locked — do not weaken):
//   * NO USCIS demo account exists or is used. No account is
//     created on uscis.gov for teaching, no real USCIS session is
//     recorded, and no form is completed inside the real USCIS
//     system. A USCIS account is always the client's own (founder
//     lock, Dec 11, 2026).
//   * Every screen carries the PRACTICE banner. The screens wear
//     NIPTEI's identity, never USCIS branding, and the training
//     chrome never shows a government address bar.
//   * Every value on every screen belongs to the fictional EXAMPLE
//     person below — worked-example rule. No real person's data.
//   * The payment step is a STOP, not a simulation: the lesson
//     teaches that the client enters their OWN card in their OWN
//     account, and no payment is ever completed inside a lesson.
//     There is no card field anywhere in this data.
//   * Monitoring honesty: the client copies their real receipt
//     number from their own USCIS account into NIPTEI themselves.
//     Live USCIS sync is impossible before May 2027 — the receipt
//     step links to the REAL receipt field (RecordUscisStatusForm,
//     section id "record-uscis-status" on /case-status, validated
//     by validateReceiptNumber in lib/caseTracking.ts and saved
//     through POST /api/case-status into case_watch). The Studio
//     builds no copy of that field.
//
// GUIDED DIY HONESTY: a form's Guided DIY level stays closed
// until that form's teaching VIDEO actually exists. The gate is
// per form (lib/stripePrices.ts — GUIDED_DIY_AVAILABLE_FORM_CODES,
// Dec 12, 2026); the guided_diy_form Price's own offered:false is
// permanent and is never the switch. The Studio walkthrough is
// not a video and flips nothing. The video production pack for
// I-90 + I-765 lives at portal/docs/practice-studio-video-pack-
// i90-i765.md; when a video is recorded, published, and verified,
// the founder adds that form's code to the gate list in the price
// lib — never from here.

export const PRACTICE_BANNER =
  "PRACTICE — this is NIPTEI's training copy, not USCIS";

export const PRACTICE_SUBLINE =
  "Nothing you type or tap here is sent anywhere. This studio never connects to USCIS, never asks for your USCIS password, and no filing is made here. When you are ready, you file the real form in your own USCIS account or by mail — this studio teaches you every step first.";

export const PAYMENT_STOP_HEADING = "STOP — the payment step is yours alone";

export const PAYMENT_STOP_TEXT =
  "Here you enter YOUR OWN card in YOUR OWN account — we never see it, never type it, and never hold it. No payment is ever completed inside a lesson. If anyone — even someone claiming to be NIPTEI — asks for your card number or your USCIS password, stop: that is a scam, every time.";

export const EXAMPLE_PERSON = {
  name: "Jamie Example",
  note: "EXAMPLE person — every name, number, date and address in this studio belongs to this made-up person. Your real filing uses your own information, in your own account.",
  dob: "March 4, 1990 (EXAMPLE)",
  aNumber: "A000 000 000 (EXAMPLE)",
  receiptNumber: "IOE1234567890 (EXAMPLE — not a real receipt number)",
} as const;

/** The REAL receipt field the lessons hand off to. Not a copy:
 *  RecordUscisStatusForm renders this section id on /case-status
 *  and validates with validateReceiptNumber (lib/caseTracking.ts);
 *  signed-in clients use the same receipt field on their case in
 *  /portal, saved through POST /api/case-status into case_watch. */
export const RECEIPT_ENTRY = {
  href: "/case-status#record-uscis-status",
  label: "Enter your real receipt number in NIPTEI",
  portalHref: "/portal",
  portalLabel: "Open your case tracker in your portal",
} as const;

export type StudioStepKind =
  | "teach"
  | "screen"
  | "upload"
  | "review"
  | "sign"
  | "payment-stop"
  | "receipt"
  | "paper"
  | "finish";

export interface StudioField {
  label: string;
  /** The EXAMPLE person's value, shown disabled in the training
   *  screen. Never a real person's data, never a credential. */
  example: string;
  kind: "text" | "date" | "select" | "yes-no" | "long";
}

export interface StudioStep {
  id: string;
  kind: StudioStepKind;
  /** Heading of the training screen / section. */
  title: string;
  /** One line: what this screen is, in the real flow. */
  screenCaption: string;
  fields?: StudioField[];
  teach: string[];
  mistake?: string;
  uploadGood?: string;
  uploadBad?: string;
}

export interface StudioLesson {
  id: string;
  formCode: string | null;
  track: "setup" | "online" | "paper";
  title: string;
  shortTitle: string;
  minutes: number;
  intro: string;
  /** The real USCIS form page — named as the real destination for
   *  filing day. The studio itself never links a screen to it as
   *  if the screen were USCIS. */
  realFormUrl?: string;
  steps: StudioStep[];
  /** No teaching video exists for any lesson yet. A lesson's
   *  video flips Guided DIY only when it is recorded, published
   *  and verified — see the header note. */
  videoStatus: "not_recorded";
}

// ---------------------------------------------------------------------------
// LESSON 0 — Create your own USCIS account (guided setup)
// ---------------------------------------------------------------------------

const LESSON_0: StudioLesson = {
  id: "lesson-0-account-setup",
  formCode: null,
  track: "setup",
  title: "Lesson 0 — Create your own USCIS account",
  shortTitle: "Lesson 0 · Your own account",
  minutes: 8,
  intro:
    "Every online filing starts here. Your USCIS account is yours — created by you, on your own phone or computer, with your own email and your own password. NIPTEI never creates it, never logs into it, and never sees your password. This lesson walks you through setting it up, safely, before you file anything.",
  realFormUrl: "https://www.uscis.gov/file-online",
  videoStatus: "not_recorded",
  steps: [
    {
      id: "l0-why-yours",
      kind: "teach",
      title: "Why the account must be yours",
      screenCaption: "Before you start — read this first.",
      teach: [
        "USCIS ties your cases to your account. Your receipt notices, messages from USCIS, and appointment letters live inside it.",
        "Whoever holds your password holds your case. That is why the account is created by you, with an email only you control.",
        "NIPTEI's rule — and USCIS's rule — is the same: we never create your account, never hold your password, and never ask for your sign-in code. Anyone who asks is not following the rules, whoever they say they are.",
      ],
      mistake:
        "Letting a preparer, a friend, or a 'helper' create the account under THEIR email. If they disappear, your case notices disappear with them.",
    },
    {
      id: "l0-what-you-need",
      kind: "screen",
      title: "What you need before you start",
      screenCaption: "Gather these first — the real sign-up asks for them in this order.",
      fields: [
        { label: "Your own email address", example: "jamie.example@mail.com (EXAMPLE)", kind: "text" },
        { label: "Your phone (for sign-in codes)", example: "Your own phone, in your hand", kind: "text" },
        { label: "A password you invent on the spot", example: "•••••••••• (yours alone — never shared, never shown here)", kind: "text" },
      ],
      teach: [
        "Use an email you check often and that nobody else can open. USCIS sends your email a confirmation link and, later, case updates.",
        "Your phone receives sign-in codes. Keep it with you every time you sign in.",
        "Invent the password at the real sign-up screen and keep it in a safe place only you control — a password manager, or paper kept somewhere private. Never send it to anyone, including us.",
      ],
    },
    {
      id: "l0-create",
      kind: "screen",
      title: "Creating the account — the shape of the steps",
      screenCaption: "On the real site (myaccount.uscis.gov) you do this yourself. This training screen only shows the shape.",
      fields: [
        { label: "Step 1 — enter your email", example: "jamie.example@mail.com (EXAMPLE)", kind: "text" },
        { label: "Step 2 — create your password", example: "•••••••••• (you invent it there — it is never typed here)", kind: "text" },
        { label: "Step 3 — open the confirmation email and tap the link", example: "The link proves the email is really yours", kind: "text" },
        { label: "Step 4 — set up two-factor sign-in", example: "A code to your phone or an authenticator app, every sign-in", kind: "select" },
      ],
      teach: [
        "Do this on your own phone or computer, in one sitting. The confirmation link expires if you wait too long — if it does, ask the site to send a fresh one.",
        "Turn on two-factor sign-in. It means a thief with only your password still cannot get in.",
        "The sign-in codes are for your eyes only. NIPTEI will never ask for one — not by phone, not by text, not ever.",
      ],
      mistake:
        "Using a shared family email or a work email you could lose. Your immigration notices would go to an inbox you may not control next year.",
    },
    {
      id: "l0-account-home",
      kind: "teach",
      title: "What your account home shows you",
      screenCaption: "After sign-in, this is the room everything lives in.",
      teach: [
        "My Cases — every form you file online appears here, with its receipt number and status.",
        "Inbox / messages — USCIS writes to you here. Some messages also arrive by mail; the account copy is the one you can always find again.",
        "Notices and appointment letters — receipt notices, biometrics appointments, and interview letters are posted here as PDFs. Save copies somewhere safe.",
        "When NIPTEI prepares a form With You or For You, the session happens with YOU signed into YOUR account on YOUR device — your hands stay on your own case.",
      ],
    },
    {
      id: "l0-stay-safe",
      kind: "finish",
      title: "Keep it safe — and you are ready",
      screenCaption: "Three habits protect every case you will ever file.",
      teach: [
        "Sign out when you use a shared or public computer, and never save your password on one.",
        "Never share screenshots that show your password or a sign-in code.",
        "If anyone asks for your USCIS password or code — even claiming to be USCIS or NIPTEI — stop and check with us through the phone number on this site. That request is a scam, every time.",
        "Now pick your form's practice lesson below and rehearse the filing itself, start to finish, before filing day.",
      ],
    },
  ],
};

// ---------------------------------------------------------------------------
// I-90 — ONLINE
// ---------------------------------------------------------------------------

const I90_ONLINE: StudioLesson = {
  id: "i-90-online",
  formCode: "I-90",
  track: "online",
  title: "Form I-90 — Replace your green card, filing ONLINE",
  shortTitle: "I-90 · Online",
  minutes: 18,
  intro:
    "Form I-90 replaces a permanent resident card that is expiring, expired, lost, stolen, damaged, or printed wrong — or updates it after a legal name change. This rehearsal walks the online filing screen by screen with the EXAMPLE person. One warning before anything else: if your card is a 2-year CONDITIONAL card, stop — conditional residents file Form I-751, not I-90.",
  realFormUrl: "https://www.uscis.gov/i-90",
  videoStatus: "not_recorded",
  steps: [
    {
      id: "i90o-gather",
      kind: "teach",
      title: "Before you sign in — gather these",
      screenCaption: "The online form goes faster and safer with everything on the table first.",
      teach: [
        "Your current green card (front and back) — you will type from it and upload a copy.",
        "A government photo ID (passport or driver's license).",
        "If the card was stolen: the police report, if you made one.",
        "If your name changed legally: the court order or marriage certificate that changed it.",
        "The fee: filing online costs less than paper. The exact amount lives on the USCIS Fee Schedule (Form G-1055) — confirm it there on filing day; this platform's I-90 page shows the current figures and the same confirm-first rule.",
      ],
      mistake:
        "Starting the form from memory and guessing at dates or your A-Number. Every answer should come from the card and documents in front of you.",
    },
    {
      id: "i90o-signin",
      kind: "screen",
      title: "Sign in to your own account",
      screenCaption: "The real sign-in screen asks for exactly these two things. This is a training copy of its shape.",
      fields: [
        { label: "Email address", example: "jamie.example@mail.com (EXAMPLE)", kind: "text" },
        { label: "Password", example: "•••••••••• (your own — never shared)", kind: "text" },
        { label: "Sign-in code (two-factor)", example: "The code sent to YOUR phone", kind: "text" },
      ],
      teach: [
        "You sign in yourself, on your own device — the way Lesson 0 set it up.",
        "From your account home, choose to file a form online and pick Form I-90. USCIS saves a draft as you go, so you can stop and come back — but the answers only count once you sign and pay at the end.",
      ],
    },
    {
      id: "i90o-about-you-1",
      kind: "screen",
      title: "About you — name and birth",
      screenCaption: "Section: Information about you. Type from your green card, not from memory.",
      fields: [
        { label: "Family name (last name)", example: "EXAMPLE", kind: "text" },
        { label: "Given name (first name)", example: "Jamie", kind: "text" },
        { label: "Middle name", example: "— none —", kind: "text" },
        { label: "Other names you have used", example: "Jamie Sample (maiden name) — EXAMPLE", kind: "long" },
        { label: "Date of birth", example: "March 4, 1990 (EXAMPLE)", kind: "date" },
        { label: "Country of birth", example: "Haiti (EXAMPLE)", kind: "text" },
      ],
      teach: [
        "Your legal name must match your green card letter for letter — including hyphens and second last names. If the card itself is wrong, that is a reason you pick in the next sections, not a reason to type a different name here.",
        "List every other name you have ever used — maiden names, nicknames you have used on official papers, names from before a marriage. USCIS checks your history under all of them.",
      ],
      mistake:
        "Typing the name you go by instead of the name on the card. A mismatch here can stall the new card for months.",
    },
    {
      id: "i90o-about-you-2",
      kind: "screen",
      title: "About you — your numbers",
      screenCaption: "Section: Information about you, continued.",
      fields: [
        { label: "A-Number", example: "A000 000 000 (EXAMPLE)", kind: "text" },
        { label: "USCIS online account number", example: "Only if USCIS gave you one — it is optional", kind: "text" },
        { label: "U.S. Social Security Number", example: "Optional on this form — enter it only if you have one", kind: "text" },
        { label: "Gender", example: "As shown on your documents (EXAMPLE)", kind: "select" },
      ],
      teach: [
        "Your A-Number is printed on your green card — 7 to 9 digits after the letter A. Copy it digit by digit.",
        "The USCIS online account number is NOT your A-Number. Leave it blank if you were never given one.",
      ],
      mistake:
        "Transposing two digits of the A-Number. Read it back out loud against the card before you move on.",
    },
    {
      id: "i90o-address",
      kind: "screen",
      title: "Where USCIS can reach you",
      screenCaption: "Section: Contact and address information.",
      fields: [
        { label: "Mailing address", example: "123 Example Street, Fort Pierce, FL 34950 (EXAMPLE)", kind: "long" },
        { label: "Physical address (if different)", example: "Same as mailing (EXAMPLE)", kind: "long" },
        { label: "Daytime phone", example: "(772) 555-0100 (EXAMPLE)", kind: "text" },
        { label: "Email", example: "jamie.example@mail.com (EXAMPLE)", kind: "text" },
      ],
      teach: [
        "USCIS mails your new card to the mailing address — and the post office does NOT forward USCIS mail. Use an address where you will actually receive it.",
        "If you move after filing, tell USCIS right away (Form AR-11, within 10 days) and update your account. A card mailed to an old address goes back to USCIS.",
      ],
      mistake:
        "Using an address you are about to leave. Cards have been destroyed after sitting undeliverable — the address is part of the filing, not a detail.",
    },
    {
      id: "i90o-reason",
      kind: "screen",
      title: "Why do you need a new card?",
      screenCaption: "Section: Reason for replacement. Pick the one true reason — it decides the fee and the evidence.",
      fields: [
        {
          label: "Reason for replacement",
          example: "My card has expired or will expire within 6 months (EXAMPLE choice)",
          kind: "select",
        },
      ],
      teach: [
        "The real list includes: card expiring or expired · card lost · card stolen · card damaged or destroyed · card never received · card printed with wrong information because of a USCIS error · card printed with wrong information because of YOUR error · your name changed legally · card contains an old format that must be replaced.",
        "The reason changes what you owe and what you upload. Wrong information that was USCIS's error costs no fee. Wrong information that was your error, or a legal name change, is filed with the fee and the proof (court order or marriage certificate for a name change).",
        "STOP if your card is a 2-year conditional card: you do not have a replacement reason at all — you file Form I-751 to remove conditions. Filing I-90 instead wastes the fee and the time.",
      ],
      mistake:
        "Picking 'expired' for a card that was actually stolen, to keep it simple. The reason, the fee, and the evidence must tell the same true story.",
    },
    {
      id: "i90o-biographic",
      kind: "screen",
      title: "Biographic information",
      screenCaption: "Section: What you look like — USCIS uses this with your biometrics.",
      fields: [
        { label: "Ethnicity", example: "EXAMPLE selection", kind: "select" },
        { label: "Race", example: "EXAMPLE selection", kind: "select" },
        { label: "Height", example: "5 ft 6 in (EXAMPLE)", kind: "text" },
        { label: "Weight", example: "150 lb (EXAMPLE)", kind: "text" },
        { label: "Eye color", example: "Brown (EXAMPLE)", kind: "select" },
        { label: "Hair color", example: "Black (EXAMPLE)", kind: "select" },
      ],
      teach: [
        "Answer as you are today. USCIS compares this with the photo and fingerprints taken at your biometrics appointment.",
      ],
    },
    {
      id: "i90o-upload",
      kind: "upload",
      title: "Upload your evidence",
      screenCaption: "Section: Evidence. The online form asks for clear copies — here is the good and the bad.",
      teach: [
        "Copy of your current green card, front AND back (if you still have it).",
        "If stolen: the police report, if you made one. If lost or damaged: upload what you have — a photo of the damaged card helps.",
        "If your name changed: the court order or marriage certificate. If the card was printed wrong: a copy showing the error.",
        "Files must be the types the form lists (PDF, JPG, or PNG), under the size limit shown on the real screen. A foreign-language document needs its full English translation and the translator's signed certificate, uploaded with it.",
      ],
      uploadGood:
        "GOOD: the whole card flat in the frame, all four corners visible, every letter and number readable, no fingers covering the A-Number.",
      uploadBad:
        "BAD: a blurry photo taken at an angle, glare across the card, corners cut off, or the number hidden. USCIS can reject evidence it cannot read — and a rejection letter costs you weeks.",
    },
    {
      id: "i90o-review",
      kind: "review",
      title: "Review every answer before you sign",
      screenCaption: "The real form shows you a full summary and lets you jump back to fix any section.",
      teach: [
        "Read the summary the way an officer will: name against the card, A-Number digit by digit, dates, the reason, the mailing address.",
        "Check that every upload actually attached — the summary lists your evidence. A missing front-of-card copy is the most common I-90 delay.",
        "Fixing things here is free. Fixing them after you file means letters, months, and sometimes a new fee.",
      ],
      mistake:
        "Skimming the review because 'it looked right while typing.' Most I-90 problems are one wrong digit that the review screen would have caught.",
    },
    {
      id: "i90o-sign",
      kind: "sign",
      title: "Your statement and signature",
      screenCaption: "Section: Applicant's statement and signature.",
      fields: [
        { label: "Type your full legal name to sign", example: "Jamie Example (EXAMPLE signature)", kind: "text" },
      ],
      teach: [
        "You certify, under penalty of perjury, that everything in the form is true and correct. Signing is a legal act, not a formality.",
        "If an interpreter read the form to you, or a preparer typed from your answers, the form asks who helped — answer honestly. Hiding a helper is itself a problem; honest help is allowed and declared.",
        "After you sign, the form locks. The next step is payment — and that step is yours alone.",
      ],
    },
    {
      id: "i90o-payment",
      kind: "payment-stop",
      title: PAYMENT_STOP_HEADING,
      screenCaption: "The real form now shows the government fee and asks for payment. In this lesson, we stop here — on purpose.",
      teach: [
        "On filing day, the fee shown is the USCIS fee for filing Form I-90 online — confirm the exact amount on the USCIS Fee Schedule (Form G-1055) before you pay, the same day.",
        PAYMENT_STOP_TEXT,
        "Pay only inside your own account, on the real USCIS screen, with your own card or bank account. When your payment goes through, USCIS shows a confirmation screen — that screen carries your receipt number. Stay on this lesson: the next step shows you exactly where it is and what to do with it.",
      ],
    },
    {
      id: "i90o-receipt",
      kind: "receipt",
      title: "Your receipt number — and bringing it home to NIPTEI",
      screenCaption: "The confirmation screen is the finish line of the filing — and the start of watching your case.",
      fields: [
        { label: "Receipt number on the confirmation screen", example: EXAMPLE_PERSON.receiptNumber, kind: "text" },
      ],
      teach: [
        "Online filings get a receipt number starting with IOE, followed by 10 digits. It is on the confirmation screen, in your account's case list, and on the receipt notice (Form I-797C) USCIS posts to your account and mails to you.",
        "Write it down and keep the I-797C. It is the key to every status check from now on.",
        "Then enter it in NIPTEI — use the button under this step. It opens the real receipt field on our Case Status page (the same field our tracker validates). Signed in? Your case in your portal has the same receipt field. We show your case status from what you and your preparer record — NIPTEI cannot pull live status from USCIS, and nobody can before USCIS opens production access (no earlier than May 2027). Anyone who promises live tracking today is not telling the truth.",
      ],
    },
    {
      id: "i90o-after",
      kind: "finish",
      title: "What happens next",
      screenCaption: "After the receipt: the honest timeline.",
      teach: [
        "Biometrics: USCIS usually schedules a short appointment to take your photo and fingerprints. The notice comes to your account and by mail — do not miss it; reschedule through your account if you truly cannot go.",
        "Your new card is mailed to your mailing address. Watch your account and your mailbox, and keep your address current.",
        "Processing times vary. Check the official USCIS processing-times tool the way our USCIS Tools page teaches — and record what USCIS shows you in your NIPTEI tracker so your preparer sees it too.",
      ],
    },
  ],
};

// ---------------------------------------------------------------------------
// I-90 — PAPER
// ---------------------------------------------------------------------------

const I90_PAPER: StudioLesson = {
  id: "i-90-paper",
  formCode: "I-90",
  track: "paper",
  title: "Form I-90 — Replace your green card, filing on PAPER",
  shortTitle: "I-90 · Paper",
  minutes: 16,
  intro:
    "The paper I-90 is the same case on paper: same reasons, same evidence, mailed instead of uploaded. This rehearsal fills a training copy Part by Part with the EXAMPLE person — including Part 7, where extra information goes. First rule of paper: check the edition date at the bottom of the form (the current edition is dated 01/20/25). An old edition comes back rejected. And the same warning: a 2-year CONDITIONAL card means Form I-751, never I-90.",
  realFormUrl: "https://www.uscis.gov/i-90",
  videoStatus: "not_recorded",
  steps: [
    {
      id: "i90p-rules",
      kind: "teach",
      title: "Paper rules before you write anything",
      screenCaption: "Five minutes of rules saves a rejected packet.",
      teach: [
        "Print the form single-sided, on plain white paper. Type it or write in black ink, in capital letters, inside the boxes.",
        "Answer every question. If a question does not apply, write 'N/A'; if the true answer is none, write 'None' — the form's instructions say which. Blank answers can be read as missing answers.",
        "The paper fee is higher than the online fee, and it is paid with Form G-1450 (card) or Form G-1650 (ACH bank transfer) placed in the packet — checks and money orders are no longer accepted without an approved exemption (Form G-1651). Confirm the exact fee on the USCIS Fee Schedule (G-1055) the week you mail.",
        "Never mail original documents unless USCIS asks. Mail clear copies; keep the originals and a full copy of the packet for yourself.",
      ],
    },
    {
      id: "i90p-part1",
      kind: "paper",
      title: "Part 1 — Information About You",
      screenCaption: "Training copy, Part 1. Items 1–13 in the real form.",
      fields: [
        { label: "Item 1 — Family name / Given name / Middle name", example: "EXAMPLE / Jamie / — none —", kind: "text" },
        { label: "Items 2–4 — Other names used · Date of birth · Country of birth", example: "Jamie Sample (EXAMPLE) · 03/04/1990 · Haiti", kind: "long" },
        { label: "Items 5–7 — A-Number · USCIS account number (if any) · SSN (if any)", example: "A000000000 (EXAMPLE)", kind: "text" },
        { label: "Items 8–13 — Mailing address · Physical address · Phone · Email", example: "123 Example Street, Fort Pierce, FL 34950 (EXAMPLE)", kind: "long" },
      ],
      teach: [
        "Name exactly as it appears on your green card. Other names: every name you have used on official papers.",
        "The mailing address is where the new card will be mailed — and USCIS mail is not forwarded. If you move, file Form AR-11 within 10 days.",
      ],
      mistake:
        "Writing a nickname or a shortened name 'because everyone knows me by it.' The card is printed from this Part.",
    },
    {
      id: "i90p-part2",
      kind: "paper",
      title: "Part 2 — Application Type (your reason)",
      screenCaption: "Training copy, Part 2. One true reason — it decides the fee and the evidence.",
      fields: [
        {
          label: "Reason for replacement (tick ONE box)",
          example: "My card has already expired or will expire within 6 months (EXAMPLE choice)",
          kind: "select",
        },
      ],
      teach: [
        "Part 2 first confirms your status, then asks the reason: expired/expiring · lost · stolen · destroyed or mutilated · never received · wrong information due to a USCIS (DHS) error · wrong information that was your error · legal name change · old-format card.",
        "USCIS error = no fee, and you send the wrong card back with proof of the correct information. Your error or a name change = fee applies; a name change needs the court order or marriage certificate copy.",
        "CONDITIONAL RESIDENTS STOP: a 2-year card is removed of conditions with Form I-751. There is no I-90 box for you, and USCIS will not refund a wrong filing.",
      ],
    },
    {
      id: "i90p-part3",
      kind: "paper",
      title: "Part 3 — Biographic Information",
      screenCaption: "Training copy, Part 3.",
      fields: [
        { label: "Ethnicity · Race", example: "EXAMPLE selections", kind: "select" },
        { label: "Height · Weight", example: "5 ft 6 in · 150 lb (EXAMPLE)", kind: "text" },
        { label: "Eye color · Hair color", example: "Brown · Black (EXAMPLE)", kind: "select" },
      ],
      teach: [
        "Answer as you are today — USCIS compares this Part with your biometrics appointment.",
      ],
    },
    {
      id: "i90p-part456",
      kind: "paper",
      title: "Parts 4–6 — Statement, interpreter, preparer, signature",
      screenCaption: "Training copy, Parts 4–6. An unsigned form is a rejected form.",
      fields: [
        { label: "Part 4 — Applicant's signature + date", example: "Jamie Example — signed in ink (EXAMPLE)", kind: "text" },
        { label: "Part 5 — Interpreter (only if one read the form to you)", example: "Name, contact, certification, signature — or 'N/A'", kind: "long" },
        { label: "Part 6 — Preparer (only if someone prepared it for you)", example: "Name, contact, signature — or 'N/A'", kind: "long" },
      ],
      teach: [
        "Part 4: you state whether you read the form yourself or an interpreter read it, certify your answers are true, and SIGN in ink with the date. No signature, no processing — USCIS returns the packet.",
        "Parts 5 and 6 are honesty boxes: if an interpreter or preparer helped, they sign their Part. Declared help is allowed; hidden help is the problem.",
      ],
      mistake:
        "Signing for someone else, or letting the preparer sign Part 4. Only the applicant signs Part 4 — always.",
    },
    {
      id: "i90p-part7",
      kind: "paper",
      title: "Part 7 — Additional Information (where extra answers go)",
      screenCaption: "Training copy, Part 7. This is the form's official overflow page — use it instead of squeezing or skipping.",
      fields: [
        { label: "Page Number · Part Number · Item Number", example: "Page 3 · Part 2 · Item 4 (EXAMPLE reference)", kind: "text" },
        { label: "The extra information", example: "'My legal name changed from Jamie Sample to Jamie Example by court order dated…' (EXAMPLE)", kind: "long" },
      ],
      teach: [
        "Ran out of room — a long name history, a second address, an explanation for your reason? Write it in Part 7 and label it with the Page, Part, and Item it belongs to, exactly as the fields above show.",
        "Need more than one Part 7 block? The form prints several; if you still need more, copy the Part 7 page and include the copies, each labelled.",
        "Never write answers in the margins or on the back of a page. Officers scan the form; margin notes get lost, Part 7 entries do not.",
      ],
    },
    {
      id: "i90p-evidence",
      kind: "upload",
      title: "What goes in the envelope — evidence",
      screenCaption: "Copies, never originals (unless USCIS asks in writing).",
      teach: [
        "A clear copy of your current green card, front and back (if you have it). Stolen: the police report copy, if you made one. Damaged: a copy of the damaged card. Name change: the court order or marriage certificate copy.",
        "Wrong information from a USCIS error: include the wrong card itself, as the instructions direct, with proof of the correct information.",
        "A foreign-language document travels with its full English translation and the translator's signed certificate.",
      ],
      uploadGood:
        "GOOD: flat, complete copies — all four corners, every word readable, front and back on separate pages.",
      uploadBad:
        "BAD: a dark, cropped photocopy with the A-Number cut off. If you cannot read the copy, neither can the officer.",
    },
    {
      id: "i90p-assembly",
      kind: "review",
      title: "Assemble the packet — the 4-Gate check",
      screenCaption: "Run all four gates before the envelope closes.",
      teach: [
        "Gate 1 — Right edition: 01/20/25 at the bottom of every page, and every page present.",
        "Gate 2 — Right fee: the exact paper fee from the Fee Schedule, paid by Form G-1450 (card) or G-1650 (ACH) placed on top of the form — no checks. If your reason is a USCIS error, the fee is $0 and your proof rides on top instead.",
        "Gate 3 — Signed and complete: Part 4 signed and dated in ink; no blanks that should say N/A or None; Part 7 used for anything extra.",
        "Gate 4 — Translations, copies, and assembly: translations with certificates behind their documents; Form G-1145 on the very top if you want a text/email when USCIS accepts the packet; single-sided pages, fastened so nothing falls out.",
        "Photocopy the ENTIRE packet — every page — before you mail it. Your copy is your proof of what you sent.",
      ],
    },
    {
      id: "i90p-mail",
      kind: "teach",
      title: "Mail it — to the address for THIS form, verified today",
      screenCaption: "Addresses change. The rule matters more than the address.",
      teach: [
        "Form I-90 paper filings go to the USCIS Phoenix lockbox — but never mail from memory: open the Direct Filing Addresses for Form I-90 from our I-90 filing guide (or the USCIS I-90 page) on the day you mail and copy the address exactly, including the Attn line and ZIP, which differ for USPS versus FedEx/UPS.",
        "Mail with tracking and keep the tracking receipt with your packet copy.",
        "USCIS sends the receipt notice (Form I-797C) to your mailing address, then a biometrics appointment notice. Watch both your mailbox and, if you filed a G-1145, your texts/email.",
      ],
      mistake:
        "Mailing to an address from an old video or a friend's case. A packet that lands at the wrong lockbox loses weeks before it is even opened.",
    },
    {
      id: "i90p-receipt",
      kind: "receipt",
      title: "Your receipt number — and bringing it home to NIPTEI",
      screenCaption: "The I-797C receipt notice is the key to your case. It arrives by mail for paper filings.",
      fields: [
        { label: "Receipt number on the I-797C (top of the notice)", example: EXAMPLE_PERSON.receiptNumber, kind: "text" },
      ],
      teach: [
        "Every receipt number is three letters plus 10 digits — online filings start with IOE; paper filings may start with a service-center prefix such as IOE or MSC. It sits at the top of your I-797C.",
        "Enter it in NIPTEI with the button under this step — it opens the real receipt field on our Case Status page, the same field our tracker validates. Signed in? Your case in your portal carries the same field.",
        "Honest limit, stated plainly: NIPTEI shows your status from what you or your preparer record from USCIS — there is no live USCIS feed for anyone before May 2027 at the earliest. Keep recording what USCIS shows you, and your tracker stays true.",
      ],
    },
  ],
};

// ---------------------------------------------------------------------------
// I-765 — ONLINE
// ---------------------------------------------------------------------------

const I765_ONLINE: StudioLesson = {
  id: "i-765-online",
  formCode: "I-765",
  track: "online",
  title: "Form I-765 — Work permit, filing ONLINE",
  shortTitle: "I-765 · Online",
  minutes: 22,
  intro:
    "Form I-765 asks USCIS for an Employment Authorization Document — the work permit card. This rehearsal walks the online filing with the EXAMPLE person. Two things decide this form before you type anything: your ELIGIBILITY CATEGORY (the code that says why you may work) and the truth that each person files their OWN I-765 — there are no children or family members on your form; a child who qualifies files their own I-765, and so does a spouse.",
  realFormUrl: "https://www.uscis.gov/i-765",
  videoStatus: "not_recorded",
  steps: [
    {
      id: "i765o-category-first",
      kind: "teach",
      title: "First decision — your eligibility category",
      screenCaption: "The category is the case. Everything else is details.",
      teach: [
        "USCIS grants work permits by category. The most common: (c)(9) — you have a green card application (I-485) pending · (c)(8) — your asylum application is pending · (a)(12) — you hold TPS · (c)(3) — student OPT · (c)(31) — approved VAWA self-petitioner. Your category decides your fee, your evidence, and where a paper form is mailed.",
        "Asylum (c)(8) has a clock: you may FILE the I-765 only after your asylum application has been pending 150 days, and USCIS cannot grant the permit until 180 days — and delays you cause can stop the clock. Our USCIS Tools page teaches the 180-day clock in full.",
        "Online filing is open only for the categories USCIS lists. If your category is not offered online, file on paper — the paper lesson in this studio walks it Part by Part.",
        "If you are not sure which category is yours, stop and ask before filing — a wrong category is the single most common I-765 mistake, and it is a legal question a preparer cannot decide for you. An attorney or DOJ-accredited representative can.",
      ],
      mistake:
        "Copying a friend's category because 'our cases are the same.' Two cases that look alike can sit in different categories with different fees and evidence.",
    },
    {
      id: "i765o-gather",
      kind: "teach",
      title: "Gather these before you sign in",
      screenCaption: "The checklist depends on your category — this is the full set.",
      teach: [
        "Passport or government photo ID · a recent 2×2 passport-style photo (you upload a digital copy online) · your I-94 arrival record, if you have one.",
        "Renewal or replacement: your current or prior work permit, front and back.",
        "(c)(9): your I-485 receipt notice. (c)(8): proof your asylum was filed and when. (a)(12): your TPS approval or receipt. Student (c)(3): your I-20 with the OPT recommendation.",
        "The fee for your category and filing method — confirm the exact figure on the USCIS Fee Schedule (G-1055) on filing day. A standalone online I-765 and an I-765 riding on a pending fee-paid I-485 do NOT cost the same; the payment step in this lesson teaches both.",
      ],
    },
    {
      id: "i765o-signin-start",
      kind: "screen",
      title: "Sign in and start the form",
      screenCaption: "Your own account (Lesson 0), then: file a form online → Form I-765.",
      fields: [
        { label: "Email address", example: "jamie.example@mail.com (EXAMPLE)", kind: "text" },
        { label: "Password", example: "•••••••••• (your own — never shared)", kind: "text" },
        { label: "Form selected", example: "I-765, Application for Employment Authorization", kind: "select" },
      ],
      teach: [
        "USCIS saves your draft as you go. You can stop and return — nothing counts until you sign and pay.",
      ],
    },
    {
      id: "i765o-getting-started",
      kind: "screen",
      title: "Getting started — reason and category",
      screenCaption: "Section: Getting started. These two answers steer the whole form.",
      fields: [
        { label: "Reason for applying", example: "Initial permission to accept employment (EXAMPLE choice)", kind: "select" },
        { label: "Eligibility category", example: "(c)(9) — adjustment of status applicant (EXAMPLE choice)", kind: "select" },
        { label: "Have you ever applied for an EAD before?", example: "No (EXAMPLE)", kind: "yes-no" },
      ],
      teach: [
        "Reason: initial (first permit under this category), renewal (same category, card expiring), or replacement (card lost, stolen, damaged, or printed wrong).",
        "Category: pick YOUR code from the list in the step before this one. The form changes its questions and evidence list based on this answer.",
        "Renewing? File inside the window USCIS recommends — up to 180 days before the card expires for most categories — so the new card arrives before the old one runs out.",
      ],
      mistake:
        "Choosing 'replacement' for an expiring card, or 'renewal' for a lost one. USCIS treats them differently, and the wrong one can be denied outright.",
    },
    {
      id: "i765o-about-you-1",
      kind: "screen",
      title: "About you — name and birth",
      screenCaption: "Section: About you.",
      fields: [
        { label: "Family name / Given name / Middle name", example: "EXAMPLE / Jamie / — none —", kind: "text" },
        { label: "Other names used (maiden, previous, nicknames on papers)", example: "Jamie Sample (EXAMPLE)", kind: "long" },
        { label: "Date of birth", example: "March 4, 1990 (EXAMPLE)", kind: "date" },
        { label: "Gender · Marital status", example: "EXAMPLE selections", kind: "select" },
        { label: "City/town of birth · Country of birth", example: "Port-au-Prince, Haiti (EXAMPLE)", kind: "text" },
        { label: "Country or countries of citizenship or nationality", example: "Haiti (EXAMPLE)", kind: "text" },
      ],
      teach: [
        "Your name goes on the work permit card exactly as typed here — match your passport or ID.",
        "List other names honestly and completely; USCIS runs your history under every name you give — and the ones you don't give can surface anyway.",
      ],
    },
    {
      id: "i765o-about-you-2",
      kind: "screen",
      title: "About you — address and numbers",
      screenCaption: "Section: About you, continued.",
      fields: [
        { label: "Mailing address", example: "123 Example Street, Fort Pierce, FL 34950 (EXAMPLE)", kind: "long" },
        { label: "Physical address (if different)", example: "Same as mailing (EXAMPLE)", kind: "long" },
        { label: "A-Number (if any)", example: "A000 000 000 (EXAMPLE)", kind: "text" },
        { label: "USCIS online account number (if any)", example: "Optional — only if USCIS gave you one", kind: "text" },
        { label: "U.S. Social Security Number (if any)", example: "Only if one was ever issued to you", kind: "text" },
        { label: "Do you want the Social Security Administration to issue you a card?", example: "Yes (EXAMPLE choice)", kind: "yes-no" },
      ],
      teach: [
        "Your work permit is MAILED to the mailing address, and USCIS mail is not forwarded. If you move, file Form AR-11 within 10 days and update USCIS.",
        "The Social Security question is a real convenience: answer yes, and if your permit is approved, your Social Security card arrives by mail shortly after — no separate SSA office trip. Answer truthfully about any number already issued to you.",
      ],
      mistake:
        "Claiming an SSN that was never yours, or inventing one. Leave it blank if you have never been issued one — blank is correct, invented is fraud.",
    },
    {
      id: "i765o-arrival",
      kind: "screen",
      title: "Your arrival and prior filings",
      screenCaption: "Section: Information about your last arrival and your other filings. Some categories see fewer questions here.",
      fields: [
        { label: "I-94 arrival/departure record number", example: "00000000000 (EXAMPLE)", kind: "text" },
        { label: "Date of last arrival · Place of last arrival", example: "January 12, 2023 · Miami, FL (EXAMPLE)", kind: "long" },
        { label: "Status at last arrival · Current immigration status", example: "EXAMPLE entries from the person's real history", kind: "text" },
        { label: "Passport number · Passport expiry · Travel document number (if any)", example: "X0000000 (EXAMPLE)", kind: "text" },
        { label: "Prior EAD applications — receipt numbers and outcomes", example: "None (EXAMPLE)", kind: "long" },
      ],
      teach: [
        "Answer from your documents — passport stamps, your I-94 printout (free from CBP's I-94 site), and any prior notices. Guessing at arrival dates is how honest cases pick up avoidable questions.",
        "If you filed for a work permit before, say so and give the receipt numbers. USCIS has the records either way; your honesty is what is being measured.",
      ],
    },
    {
      id: "i765o-upload",
      kind: "upload",
      title: "Upload your evidence — by category",
      screenCaption: "Section: Evidence. The form lists what YOUR category must prove.",
      teach: [
        "Everyone: a 2×2 passport-style photo (digital copy online) and a copy of your passport or government ID.",
        "(c)(9): your I-485 receipt notice. (c)(8): proof of your pending asylum and its filing date. (a)(12): TPS approval or receipt. Renewal/replacement: your prior EAD, front and back. Arrival-based categories: your I-94.",
        "Foreign-language documents need the full English translation and the translator's signed certificate, uploaded together.",
      ],
      uploadGood:
        "GOOD photo: white or off-white background, head centred, no glasses, no hat, taken within 30 days — the same rules as a passport photo, because it prints on your card.",
      uploadBad:
        "BAD photo: a selfie with a busy background, sunglasses, an old photo, or a filtered picture. A bad photo can hold up or kill the card — retake it; it costs two minutes.",
    },
    {
      id: "i765o-review",
      kind: "review",
      title: "Review — with the category in front of you",
      screenCaption: "The summary screen. Check it like an officer and like a friend, both.",
      teach: [
        "Category first: is the code on the summary YOUR code? Then reason (initial/renewal/replacement), name spelling, mailing address, A-Number.",
        "Confirm every required upload is listed. Missing evidence for your category is the top cause of I-765 Requests for Evidence — each one costs months.",
      ],
      mistake:
        "Reviewing only the spelling. On this form, the expensive errors are the category, the reason, and the missing upload — check those three twice.",
    },
    {
      id: "i765o-sign",
      kind: "sign",
      title: "Your statement and signature",
      screenCaption: "Section: Applicant's statement and signature.",
      fields: [
        { label: "Type your full legal name to sign", example: "Jamie Example (EXAMPLE signature)", kind: "text" },
      ],
      teach: [
        "You certify under penalty of perjury that the application and evidence are true and correct.",
        "Interpreter and preparer declarations appear here if someone helped you — declare help honestly. Clerical help is allowed; hidden help is not.",
      ],
    },
    {
      id: "i765o-payment",
      kind: "payment-stop",
      title: PAYMENT_STOP_HEADING,
      screenCaption: "The real form shows your category's fee and asks for payment. This lesson stops here — on purpose.",
      teach: [
        "The fee depends on your category and how you file. Two figures to know how to check: a standalone I-765 filed online carries the online standalone fee, while an I-765 filed with a PENDING I-485 that was itself filed with a fee after April 1, 2024 carries the lower concurrent fee — the platform's I-765 page shows both, and the USCIS Fee Schedule (G-1055) is the final word on filing day.",
        PAYMENT_STOP_TEXT,
        "When your payment clears in your own account, USCIS issues the confirmation with your receipt number. The next step shows you where it is and how it comes home to NIPTEI.",
      ],
    },
    {
      id: "i765o-receipt",
      kind: "receipt",
      title: "Your receipt number — and bringing it home to NIPTEI",
      screenCaption: "Confirmation screen → receipt notice → your tracker. Three homes for one number.",
      fields: [
        { label: "Receipt number on the confirmation screen", example: EXAMPLE_PERSON.receiptNumber, kind: "text" },
      ],
      teach: [
        "Online I-765 filings receive an IOE receipt number — on the confirmation screen, in your account's case list, and on the I-797C receipt notice posted to your account and mailed to you.",
        "Enter it in NIPTEI with the button under this step — the real receipt field on our Case Status page, the same one our tracker validates; signed-in clients find the same field on their case in the portal. Recording what USCIS shows you — the status words and the date — is how your tracker and your preparer stay in step. There is no live USCIS feed for anyone before May 2027 at the earliest; beware anyone selling one.",
        "Keep the I-797C itself. If USCIS later asks about this filing, that notice is your proof of the day it was received.",
      ],
    },
    {
      id: "i765o-after",
      kind: "finish",
      title: "What happens next",
      screenCaption: "After the receipt: biometrics, the card, and the wait — honestly.",
      teach: [
        "Biometrics: many applicants are scheduled for a photo-and-fingerprints appointment; some have prior biometrics reused, and USCIS says so in a notice. Either way, the notice comes to your account and your mailbox — follow it.",
        "If you asked for a Social Security card in the form, it arrives by mail after the permit is approved.",
        "The card itself is mailed to your mailing address — not forwarded. Keep the address current (AR-11 within 10 days of any move).",
        "Check processing times with the official tool, the way our USCIS Tools page teaches, and record what you see in your NIPTEI tracker. A quiet case inside normal times is normal; a case outside them has doors (e-Request) that the same page explains.",
      ],
    },
  ],
};

// ---------------------------------------------------------------------------
// I-765 — PAPER
// ---------------------------------------------------------------------------

const I765_PAPER: StudioLesson = {
  id: "i-765-paper",
  formCode: "I-765",
  track: "paper",
  title: "Form I-765 — Work permit, filing on PAPER",
  shortTitle: "I-765 · Paper",
  minutes: 20,
  intro:
    "The paper I-765 is how many categories must file — and where the famous Item 27 lives. This rehearsal fills a training copy Part by Part with the EXAMPLE person. Edition discipline first: use ONLY the 08/21/25 edition — the 09/15/26 edition is NOT accepted. And remember from the online lesson: each person files their own I-765. No children, no spouse ride on yours; a child who qualifies gets their own form, their own fee, their own envelope.",
  realFormUrl: "https://www.uscis.gov/i-765",
  videoStatus: "not_recorded",
  steps: [
    {
      id: "i765p-rules",
      kind: "teach",
      title: "Paper rules before you write anything",
      screenCaption: "The paper form punishes small sloppiness. These rules prevent it.",
      teach: [
        "Edition: 08/21/25 only (bottom of the form). Print single-sided; type or write in black ink, capital letters, inside the boxes.",
        "Your category decides three things: the fee, the evidence, and the MAILING ADDRESS — the I-765 address table is organised by category. Never use an address from memory or from another category's case.",
        "Confirm the fee for your category on the USCIS Fee Schedule (G-1055) the week you mail. Paper payment rides in the packet as Form G-1450 (card) or G-1650 (ACH) — no checks or money orders without an approved G-1651 exemption.",
        "Answer everything; write 'N/A' or 'None' where the instructions direct. Mail copies, never originals, and keep a full photocopy of the packet.",
      ],
    },
    {
      id: "i765p-part1",
      kind: "paper",
      title: "Part 1 — Reason for Applying",
      screenCaption: "Training copy, Part 1. One box — and it must be the true one.",
      fields: [
        { label: "Item 1.a — Initial permission to accept employment", example: "Not ticked (EXAMPLE)", kind: "select" },
        { label: "Item 1.b — Replacement of a lost, stolen, or damaged EAD (or one never received)", example: "Not ticked (EXAMPLE)", kind: "select" },
        { label: "Item 1.c — Renewal of permission to accept employment", example: "TICKED — this EXAMPLE person is renewing (EXAMPLE)", kind: "select" },
      ],
      teach: [
        "Initial = first permit in this category. Replacement = the card itself is gone or wrong — including a card USCIS printed incorrectly (that reason can carry no fee when the error was USCIS's). Renewal = same category, card expiring.",
        "Renewals: USCIS recommends filing up to 180 days before expiry for most categories, so you are never left unable to work while the new card is made.",
      ],
      mistake:
        "Ticking 1.c Renewal for a card that was stolen. A stolen card is 1.b Replacement — different evidence, different handling.",
    },
    {
      id: "i765p-part2-name",
      kind: "paper",
      title: "Part 2 — Your name and other names (Items 1–7)",
      screenCaption: "Training copy, Part 2, first block.",
      fields: [
        { label: "Item 1 — Your full legal name (Family / Given / Middle)", example: "EXAMPLE / Jamie / — none —", kind: "text" },
        { label: "Items 2–7 — Other names used (maiden, married, nicknames on papers)", example: "Jamie Sample (EXAMPLE)", kind: "long" },
      ],
      teach: [
        "The permit card prints the Item 1 name. Match your passport or ID exactly.",
        "Use the extra Item 2–7 lines for every other name — and Part 6 if you run out. USCIS checks your history under all of them.",
      ],
    },
    {
      id: "i765p-part2-address",
      kind: "paper",
      title: "Part 2 — Address, contact, and personal facts",
      screenCaption: "Training copy, Part 2, middle block.",
      fields: [
        { label: "U.S. mailing address (where the card will be mailed)", example: "123 Example Street, Fort Pierce, FL 34950 (EXAMPLE)", kind: "long" },
        { label: "Safe mailing / in-care-of line (only if the form offers it and you need it)", example: "Blank in this EXAMPLE", kind: "text" },
        { label: "U.S. physical address (if different from mailing)", example: "Same as mailing (EXAMPLE)", kind: "long" },
        { label: "Phone · Email", example: "(772) 555-0100 · jamie.example@mail.com (EXAMPLE)", kind: "text" },
        { label: "Date of birth · Gender · Marital status", example: "03/04/1990 (EXAMPLE) · selections as documented", kind: "long" },
        { label: "City/town + country of birth · Country of citizenship or nationality", example: "Port-au-Prince, Haiti · Haiti (EXAMPLE)", kind: "text" },
      ],
      teach: [
        "The card is mailed to the mailing address and USCIS mail is NOT forwarded. A wrong or stale address is the most preventable disaster on this form.",
        "Moved after mailing? Form AR-11 within 10 days, and tell USCIS the receipt number it applies to.",
      ],
    },
    {
      id: "i765p-part2-numbers",
      kind: "paper",
      title: "Part 2 — Your numbers, and ITEM 27: the category",
      screenCaption: "Training copy, Part 2. Item 27 is the most important box on the form.",
      fields: [
        { label: "A-Number (if any)", example: "A000000000 (EXAMPLE)", kind: "text" },
        { label: "USCIS online account number (if any)", example: "Blank — never issued one (EXAMPLE)", kind: "text" },
        { label: "U.S. Social Security Number (if ever issued to you)", example: "Blank — none issued (EXAMPLE)", kind: "text" },
        { label: "Consent for SSA card issuance (the form's Social Security questions)", example: "Yes — issue my card if approved (EXAMPLE)", kind: "yes-no" },
        { label: "ITEM 27 — Eligibility category", example: "( c ) ( 9 ) — written one letter/number per box (EXAMPLE)", kind: "text" },
      ],
      teach: [
        "Item 27 takes your category in its boxes — for example (a)(12), (c)(8), (c)(9), (c)(3)(A). Write exactly your code, one character per box. This single item routes your fee, your evidence, and your decision.",
        "Never invent an SSN, and never write one that belongs to someone else. Blank is honest; invented is fraud.",
        "Answering the SSA consent questions 'yes' lets Social Security mail your card after approval — one office trip saved, if you need the card.",
      ],
      mistake:
        "Writing the category from a friend's approval notice. If Item 27 is wrong, everything downstream — fee, evidence, mailing address — is wrong with it.",
    },
    {
      id: "i765p-part2-arrival",
      kind: "paper",
      title: "Part 2 — Arrival, passport, and prior EADs",
      screenCaption: "Training copy, Part 2, last block.",
      fields: [
        { label: "I-94 number · Date of last arrival · Place of last arrival", example: "00000000000 · 01/12/2023 · Miami, FL (EXAMPLE)", kind: "long" },
        { label: "Status at last arrival · Current immigration status", example: "From the person's real documents (EXAMPLE)", kind: "text" },
        { label: "Passport number · Country that issued it · Expiry date", example: "X0000000 · Haiti · 2030 (EXAMPLE)", kind: "text" },
        { label: "Have you ever filed Form I-765 before? Where, and the result", example: "Yes — prior receipt IOE0000000000, approved (EXAMPLE)", kind: "long" },
        { label: "Employer + E-Verify items (STEM OPT (c)(3)(C) ONLY)", example: "N/A — not this EXAMPLE person's category", kind: "text" },
      ],
      teach: [
        "Work from documents: passport, I-94 printout (free from CBP), prior notices. Dates from memory are how honest filings pick up questions.",
        "Prior filings: disclose them all, with receipt numbers where you have them. USCIS already has the file; the form is testing your candour.",
        "The employer/E-Verify block belongs ONLY to STEM OPT applicants. Everyone else leaves it alone — filling another category's block invites confusion.",
      ],
    },
    {
      id: "i765p-part345",
      kind: "paper",
      title: "Parts 3–5 — Your signature; interpreter; preparer",
      screenCaption: "Training copy, Parts 3–5. Unsigned means unfiled.",
      fields: [
        { label: "Part 3 — Applicant's statement, phone, and SIGNATURE + date", example: "Jamie Example — signed in ink (EXAMPLE)", kind: "text" },
        { label: "Part 4 — Interpreter (only if one read the form to you)", example: "Name, language, certification, signature — or 'N/A'", kind: "long" },
        { label: "Part 5 — Preparer (only if someone prepared it)", example: "Name, contact, signature — or 'N/A'", kind: "long" },
      ],
      teach: [
        "Part 3 holds your certification that the answers are true, and your ink signature. USCIS returns unsigned applications — check before the envelope, not after.",
        "Parts 4 and 5 declare help honestly. A preparer gives clerical help only and signs as preparer; an attorney or DOJ representative is a different door, with Form G-28.",
      ],
    },
    {
      id: "i765p-part6",
      kind: "paper",
      title: "Part 6 — Additional Information (where extra answers go)",
      screenCaption: "Training copy, Part 6. The official overflow — labelled, never marginal.",
      fields: [
        { label: "Page Number · Part Number · Item Number", example: "Page 3 · Part 2 · Item 27 (EXAMPLE reference)", kind: "text" },
        { label: "The extra information", example: "'I also filed Form I-765 on [date]; receipt number…' (EXAMPLE)", kind: "long" },
      ],
      teach: [
        "Use Part 6 for anything that did not fit: extra other-names, prior EAD details, an explanation your category needs. Label every entry with its Page, Part, and Item numbers so the officer lands in the right place.",
        "Out of Part 6 blocks? Copy the Part 6 page and include the copies, each labelled the same way.",
        "Never write in margins or on the back. Scanned margins disappear; Part 6 is read.",
      ],
    },
    {
      id: "i765p-evidence",
      kind: "upload",
      title: "Evidence and photos — what rides in the envelope",
      screenCaption: "By category. Copies only; originals stay home.",
      teach: [
        "Two identical 2×2 passport-style photos, taken within 30 days, name and A-Number written lightly in pencil on the back, in a small clear bag or envelope as the instructions direct.",
        "Copy of your passport or government ID · I-94 copy where your category needs it · prior EAD front and back for renewals and replacements.",
        "(c)(9): I-485 receipt copy. (c)(8): asylum filing proof. (a)(12): TPS proof. Student categories: the I-20 with OPT recommendation.",
        "Translations: any foreign-language document carries its full English translation and the translator's signed certificate directly behind it.",
      ],
      uploadGood:
        "GOOD photos: white background, full face, no glasses or head covering (unless religious/medical with the required statement), printed on photo paper, identical pair.",
      uploadBad:
        "BAD photos: a printed selfie, an old school photo, sunglasses, or a photocopy of a photo. Photo defects are a classic, needless Request for Evidence.",
    },
    {
      id: "i765p-assembly-mail",
      kind: "review",
      title: "Assemble, run the 4 Gates, and mail it to YOUR category's address",
      screenCaption: "The last lesson before the envelope: check, then send it to the right lockbox.",
      teach: [
        "Gate 1 — Right edition: 08/21/25, every page, single-sided. (The 09/15/26 edition is NOT accepted.)",
        "Gate 2 — Right fee: your category's paper fee from the Fee Schedule (G-1055), paid by G-1450 or G-1650 on top of the form. A standalone paper I-765 and a (c)(9) riding on a fee-paid pending I-485 do not cost the same — check YOUR line.",
        "Gate 3 — Signed and complete: Part 3 signed in ink and dated; Item 27 filled; N/A or None where directed; Part 6 used for overflow.",
        "Gate 4 — Photos, translations, assembly: photos in their bag on top of the form, translations behind their documents, G-1145 on the very top for acceptance texts/emails, everything fastened so nothing escapes.",
        "Mail to the Direct Filing Address FOR YOUR CATEGORY — open the table from our I-765 filing guide on mailing day and copy it exactly (USPS and courier addresses differ). Mail with tracking; keep the tracking receipt with your full packet photocopy.",
      ],
      mistake:
        "Using the address a friend used for a different category. On this form, the category IS the address — a wrong lockbox costs weeks before the clock even starts.",
    },
    {
      id: "i765p-receipt",
      kind: "receipt",
      title: "Your receipt number — and bringing it home to NIPTEI",
      screenCaption: "The I-797C arrives by mail. Its number runs everything from here.",
      fields: [
        { label: "Receipt number on the I-797C (top of the notice)", example: EXAMPLE_PERSON.receiptNumber, kind: "text" },
      ],
      teach: [
        "Three letters plus 10 digits, printed at the top of your receipt notice. Keep the notice itself — it proves the day USCIS received your application, which matters for renewals and for the asylum clock.",
        "Enter the number in NIPTEI with the button under this step — the real receipt field on our Case Status page, validated the same way our tracker validates every receipt. Signed in? The same field lives on your case in your portal.",
        "Then record what USCIS shows you, as it changes — status words and dates — so your tracker tells the truth. NIPTEI has no live USCIS feed (nobody does, before May 2027 at the earliest); what you record is what your case page shows, and that honesty is deliberate.",
      ],
    },
    {
      id: "i765p-after",
      kind: "finish",
      title: "What happens next",
      screenCaption: "Biometrics, the wait, and the card — in that order.",
      teach: [
        "A biometrics notice may follow (photo and fingerprints), or USCIS may reuse biometrics it already holds — the notice tells you which. Do not miss an appointment; reschedule through USCIS if you truly cannot attend.",
        "If you consented in Part 2, your Social Security card is mailed after the permit is approved.",
        "The EAD card arrives at your mailing address and is not forwarded — keep your address current with Form AR-11 within 10 days of any move, and reference your receipt number.",
        "Watch the official processing-times tool (our USCIS Tools page teaches how to read it), and record milestones in your NIPTEI tracker so your preparer works from the same facts you see.",
      ],
    },
  ],
};

export const STUDIO_LESSONS: StudioLesson[] = [
  LESSON_0,
  I90_ONLINE,
  I90_PAPER,
  I765_ONLINE,
  I765_PAPER,
];

export function getStudioLesson(id: string): StudioLesson | undefined {
  return STUDIO_LESSONS.find((l) => l.id === id);
}

/** Production queue for the remaining forms — locked priority
 *  order (founder, Dec 12, 2026). Visible on the Studio index.
 *  Nothing here is built in this pass; each form ships only when
 *  its walkthrough is complete AND, for Guided DIY, its video
 *  exists. */
export const STUDIO_PRODUCTION_QUEUE: {
  formCode: string;
  status: "queued";
  note: string;
}[] = [
  { formCode: "N-400", status: "queued", note: "Next — naturalization, online + paper, with the civics-test filing-date rule taught alongside Interview School." },
  { formCode: "I-130", status: "queued", note: "Petition for Alien Relative — online + paper; feeds the Family and Consular bundles." },
  { formCode: "I-485", status: "queued", note: "Adjustment of Status — the largest walkthrough; paper + online where USCIS offers it, I-864 woven in, never separated from its fee truth." },
  { formCode: "I-589", status: "queued", note: "Asylum — protected lane rules apply: clerical teaching only, the statement stays the client's own words, one-year deadline taught first." },
  { formCode: "I-131", status: "queued", note: "Travel documents — after the first four, in bundle order." },
  { formCode: "I-751", status: "queued", note: "Remove Conditions — the 90-day window taught as a deadline lesson." },
  { formCode: "I-539", status: "queued", note: "Extend/Change Status — Bundle 11's core form." },
  { formCode: "I-129F", status: "queued", note: "Fiancé(e) petition — K-1 bundle's Stage 1." },
  { formCode: "I-821", status: "queued", note: "TPS — taught designation-first; no lesson ever implies a country is designated when it is not." },
  { formCode: "I-90 / I-765 — the rest of the catalogue", status: "queued", note: "Remaining forms follow in catalogue order once the queue above is filmed and live." },
];

/** What flips what — stated once, here, so no surface can drift:
 *  the Studio walkthrough does NOT enable Guided DIY for any
 *  form. Only a recorded, published, verified teaching video
 *  does, and the flip happens in lib/stripePrices.ts by the
 *  founder, per form. */
export const GUIDED_DIY_RULE =
  "Guided DIY ($75) opens for a form only when that form's teaching VIDEO exists — recorded from this studio, published, and verified. The walkthrough alone never turns it on.";
