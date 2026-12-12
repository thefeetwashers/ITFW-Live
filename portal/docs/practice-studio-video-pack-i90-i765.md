# Practice Filing Studio — Video Production Pack: I-90 + I-765

**Status: scripts ready · videos NOT recorded · Guided DIY stays closed for both forms.**

Founder mandate, Dec 12, 2026: powerful teaching videos for the most
important forms first, showing clients where to enter information,
where to upload documents, how to sign, what happens at the payment
step, and how the receipt number comes back into NIPTEI's tracker —
for online and paper filing.

## Production rules (locked — read before recording anything)

1. **Record ONLY from the Practice Filing Studio screens**
   (`/practice-studio/...` on our own platform). Never record the
   real USCIS website, never create a USCIS account for a video,
   never type into a real filing. USCIS accounts are always the
   client's own (founder lock, Dec 11, 2026).
2. The Studio's PRACTICE banner must be visible in every shot. If a
   crop would cut it, reframe — a frame without the banner does not
   ship.
3. All data on screen is the fictional EXAMPLE person (Jamie
   Example). Never a real client, never a real receipt number.
4. The payment scene is filmed as a STOP: the narrator reads the
   stop text, the cursor never touches the pay prop, and no card
   field appears — the Studio has none, by design.
5. **Languages:** the English scripts below are the master.
   Spanish and Haitian Creole versions go through the
   locked-translation pipeline — human translation and
   native-speaker review of the exact narration before recording.
   Do NOT machine-translate these scripts and do NOT record from a
   machine translation. Until the ES/HT scripts clear that
   pipeline, the videos ship in English with the Studio's written
   lessons carrying the teaching.
6. **What flips what:** a form's Guided DIY ($75) stays closed
   until that form's video is recorded, published on the form's
   page, and verified playing end-to-end. The Studio walkthrough
   alone flips nothing. The switch is the PER-FORM GATE in
   lib/stripePrices.ts (`GUIDED_DIY_AVAILABLE_FORM_CODES`, built
   Dec 12, 2026): when a video clears, the founder adds that
   form's code to the list — one line — and pushes; the flip is
   reported built / pushed / verified like everything else. The
   `guided_diy_form` Price's own `offered: false` is PERMANENT
   and is never the switch: flipping it would open Guided DIY
   for all 112 forms at once.
7. Format: 1080p screen capture, calm pace, captions burned from
   the narration text (the narration IS the caption script — no
   paraphrase), chapter markers at each step title.

## Pack contents

| # | Video | Source lesson | Target length |
|---|-------|---------------|----------------|
| 0 | Create your own USCIS account | `lesson-0-account-setup` | ~5 min |
| 1 | I-90 Online — replace your green card | `i-90-online` | ~12 min |
| 2 | I-90 Paper — replace your green card | `i-90-paper` | ~10 min |
| 3 | I-765 Online — work permit | `i-765-online` | ~14 min |
| 4 | I-765 Paper — work permit | `i-765-paper` | ~12 min |

Storyboard convention: each row is one Studio step. "Visual" is
what the camera shows (the Studio screen, with the named callouts
highlighted in the Studio's own order). "Narration" is read
verbatim. "On-screen text" is the lower-third / caption emphasis.

---

## VIDEO 0 — Create your own USCIS account

| Step | Visual | Narration (EN, verbatim) | On-screen text |
|------|--------|--------------------------|----------------|
| 0.1 | Studio Lesson 0, step "Why the account must be yours" | "Before you file anything online, you need a USCIS account — and it has to be YOUR account. Your cases, your receipt notices, and your appointment letters live inside it. Whoever holds your password holds your case. So you will create it yourself, with your own email and your own password. We will never create it for you, and we will never ask for your password." | YOUR account. Your password. Always. |
| 0.2 | Step "What you need before you start" — highlight each field row in turn | "You need three things. An email address that only you control, and that you check often. Your phone, in your hand, for sign-in codes. And a password you will invent on the spot — keep it in a safe place only you control." | Email · Phone · A password you invent |
| 0.3 | Step "Creating the account — the shape of the steps" | "On the real USCIS account site — you go there yourself, on your own phone or computer — you enter your email, create your password, open the confirmation email they send you, and turn on two-factor sign-in. That code they text you? It is for your eyes only. We will never ask for it. Anyone who does is scamming you." | Codes are for your eyes only |
| 0.4 | Step "What your account home shows you" | "Inside your account you will find your cases, your messages from USCIS, and your notices and appointment letters. When we prepare a form with you, you are signed into your account, on your device. Your hands stay on your own case." | My Cases · Inbox · Notices |
| 0.5 | Step "Keep it safe" | "Three habits: sign out on shared computers. Never share a screenshot that shows a password or a code. And if anyone — anyone — asks for your USCIS password, stop. That request is a scam, every time. Now let's rehearse your form." | Never share your password or codes |

---

## VIDEO 1 — Form I-90, filing ONLINE

| Step | Visual | Narration (EN, verbatim) | On-screen text |
|------|--------|--------------------------|----------------|
| 1.0 | Lesson title card (Studio I-90 Online intro) | "This is the Practice Filing Studio. Everything you are about to see is a training copy — not USCIS — and every name and number belongs to Jamie Example, a made-up person. We are rehearsing Form I-90, the form that replaces your green card. One warning first: if your card is a two-year CONDITIONAL card, stop this video. Conditional residents file Form I-751 — not I-90." | PRACTICE — not USCIS · Conditional card? File I-751 |
| 1.1 | Step "Before you sign in — gather these" | "Gather these first: your current green card, a government photo ID, a police report if the card was stolen, and the court order or marriage certificate if your name changed. The fee for filing online is lower than paper — confirm the exact amount on the USCIS Fee Schedule on the day you file." | Gather first, type second |
| 1.2 | Step "Sign in to your own account" | "You sign in yourself, on your own device — the account from Lesson Zero. From your account home, choose to file a form online, and pick Form I-90. USCIS saves your draft as you go. Nothing counts until you sign and pay at the end." | Your account · Your device |
| 1.3 | Step "About you — name and birth" — cursor rests on the Family name field | "Type your name from the card, not from memory — letter for letter, hyphens and all. Then every other name you have ever used on official papers. USCIS checks your history under all of them." | Match the card, letter for letter |
| 1.4 | Step "About you — your numbers" | "Your A-Number is printed on your green card. Copy it digit by digit — then read it back out loud. The USCIS account number is different, and it is optional. Leave it blank if you were never given one." | A-Number: read it back |
| 1.5 | Step "Where USCIS can reach you" | "Your new card is mailed to the mailing address you type here — and the post office does not forward USCIS mail. Use an address where you will actually receive it. If you move after filing, tell USCIS within ten days with Form AR-11." | USCIS mail is NOT forwarded |
| 1.6 | Step "Why do you need a new card?" — highlight the reason list | "Pick the ONE true reason. Expiring. Lost. Stolen. Damaged. Never received. Printed wrong. The reason decides your fee and your evidence. If USCIS printed it wrong, there is no fee. If your name changed, you will upload the court order next." | One true reason |
| 1.7 | Step "Biographic information" | "Ethnicity, race, height, weight, eye and hair colour — answer as you are today. USCIS compares this with your biometrics appointment." | As you are today |
| 1.8 | Step "Upload your evidence" — hold on GOOD panel, then BAD panel | "Upload a clear copy of your card, front and back. Good: flat, all four corners, every number readable. Bad: blurry, glare, fingers over the A-Number. Evidence USCIS cannot read is evidence that costs you weeks." | Readable = processable |
| 1.9 | Step "Review every answer" | "Now the review screen — the cheapest insurance in the whole filing. Name against the card. A-Number digit by digit. The reason. The address. And check that every upload actually attached. Fixing things here is free. Fixing them later costs months." | Review like an officer |
| 1.10 | Step "Your statement and signature" | "You certify, under penalty of perjury, that your answers are true. Type your full legal name to sign. If an interpreter or a preparer helped you, the form asks — answer honestly. Declared help is allowed. Hidden help is the problem." | Signing is a legal act |
| 1.11 | Step "STOP — the payment step" — camera holds; cursor does NOT move to the pay prop | "Stop. This is the payment step, and it is yours alone. Here, you enter YOUR OWN card, in YOUR OWN account. We never see it. We never type it. We never hold it. No payment is ever completed inside a lesson — including this video. On filing day, you pay on the real USCIS screen, yourself. When the payment goes through, USCIS shows you a confirmation screen. That screen carries your receipt number — stay with me." | STOP — payment is yours alone |
| 1.12 | Step "Your receipt number" — highlight the receipt field, then the NIPTEI buttons | "Online filings get a receipt number starting with I-O-E, followed by ten digits. It is on this confirmation screen, in your account, and on your receipt notice. Now bring it home: enter it in NIPTEI, in the real receipt field this lesson points to. That is how your tracker watches your case — from what you and your preparer record. No one can pull live status from USCIS today, and anyone who promises that is not telling you the truth." | IOE + 10 digits → enter it in NIPTEI |
| 1.13 | Step "What happens next" | "What happens next: a biometrics appointment — photo and fingerprints. Then your new card in the mail, at the address you gave. Keep your account, keep your address current, and record what USCIS shows you in your tracker. You just rehearsed the whole filing. On filing day, it will feel familiar — because it is." | You are ready |

---

## VIDEO 2 — Form I-90, filing on PAPER

| Step | Visual | Narration (EN, verbatim) | On-screen text |
|------|--------|--------------------------|----------------|
| 2.0 | Lesson title card (I-90 Paper intro) | "Practice Filing Studio — training copy, not USCIS, and a made-up example person throughout. This is Form I-90 on paper. First rule: check the edition date at the bottom of the form — the current edition is dated January 20th, 2025. An old edition comes back rejected. And conditional residents: you file I-751, never I-90." | Edition 01/20/25 — check the bottom |
| 2.1 | Step "Paper rules" | "Print single-sided. Black ink, capital letters, inside the boxes. Answer everything — write N/A where the instructions say, and None where the true answer is none. The paper fee is paid with Form G-1450 or G-1650 in the packet. No checks. And never mail originals — clear copies only." | G-1450 or G-1650 · No checks |
| 2.2 | Step "Part 1 — Information About You" | "Part One is you: name exactly as the card shows it, every other name you have used, your A-Number, and the mailing address — the address your new card will be mailed to. USCIS mail is not forwarded, so choose it like it matters. It does." | Part 1 — the card prints from here |
| 2.3 | Step "Part 2 — Application Type" | "Part Two is your one true reason — expired, lost, stolen, damaged, never received, printed wrong, or a legal name change. The reason sets the fee and the evidence. Printed wrong by USCIS? No fee — and the wrong card goes back with your proof." | One true reason |
| 2.4 | Step "Part 3 — Biographic Information" | "Part Three: ethnicity, race, height, weight, eyes, hair — as you are today. USCIS compares it at your biometrics appointment." | Part 3 — as you are today |
| 2.5 | Step "Parts 4–6" | "Part Four is your statement and your signature — in ink, with the date. An unsigned form is a rejected form. Parts Five and Six declare your interpreter and your preparer, if you had them. Only you sign Part Four. Always." | Sign Part 4 — in ink |
| 2.6 | Step "Part 7 — Additional Information" — highlight the Page/Part/Item fields | "Ran out of room? Part Seven is the form's official overflow. Write the extra answer, and label it with the page, part, and item it belongs to — like this. Never write in the margins. Officers scan these forms; margin notes get lost. Part Seven entries do not." | Overflow? Part 7 — labelled |
| 2.7 | Step "What goes in the envelope" | "Copies, never originals: your card, front and back. The police report if it was stolen. The court order if your name changed. A foreign-language document always travels with its English translation and the translator's signed certificate." | Copies · Translations + certificates |
| 2.8 | Step "Assemble the packet — the 4-Gate check" | "Before the envelope closes, run the four gates. Right edition. Right fee. Signed and complete. Translations, copies, assembly. Form G-1145 on top if you want a text when USCIS accepts the packet. And photocopy the entire packet for yourself — your copy is your proof." | The 4 Gates |
| 2.9 | Step "Mail it" | "I-90 paper filings go to the Phoenix lockbox — but never mail from memory. On mailing day, open the Direct Filing Addresses for Form I-90 from our filing guide, and copy the address exactly. USPS and courier addresses are different. Mail with tracking, and keep the tracking receipt with your packet copy." | Verify the address on mailing day |
| 2.10 | Step "Your receipt number" | "Your receipt notice — Form I-797C — arrives by mail. Three letters, ten digits, at the top. Enter that number in NIPTEI, in the real receipt field, and record what USCIS shows you as your case moves. That is your tracker: honest, and built from real notices — never a pretend live feed." | I-797C → enter it in NIPTEI |

---

## VIDEO 3 — Form I-765, filing ONLINE

| Step | Visual | Narration (EN, verbatim) | On-screen text |
|------|--------|--------------------------|----------------|
| 3.0 | Lesson title card (I-765 Online intro) | "Practice Filing Studio — a training copy, not USCIS, with a made-up example person. This is Form I-765, the work permit. Two things before anything else. First: your eligibility category — the code that says WHY you may work — decides your fee, your evidence, everything. Second: each person files their OWN I-765. There are no children on your form, no spouse on your form. A child who qualifies files their own." | Your category is the case |
| 3.1 | Step "First decision — your eligibility category" | "The common codes: c-9, a green card application pending. c-8, asylum pending — and asylum has a clock: file after 150 days, granted no earlier than 180, and delays you cause can stop that clock. a-12, TPS. c-3, student OPT. c-31, an approved VAWA self-petition. If you are not sure which code is yours, stop and ask — that is a legal question, and guessing is the most expensive mistake on this form." | (c)(9) · (c)(8) · (a)(12) · (c)(3) · (c)(31) |
| 3.2 | Step "Gather these" | "Gather: passport or photo ID, a recent two-by-two photo, your I-94 if you have one, your prior work permit if you are renewing, and your category's proof — the I-485 receipt for c-9, asylum filing proof for c-8, TPS proof for a-12, your I-20 for student OPT." | Category proof in hand |
| 3.3 | Step "Sign in and start" | "Sign into your own account, start Form I-765, and take your time — the draft saves as you go. Nothing counts until you sign and pay." | Draft saves as you go |
| 3.4 | Step "Getting started — reason and category" — highlight the category field | "Reason first: initial, renewal, or replacement — they are different doors. Then your category. Watch: the whole form now reshapes itself around this answer. That is how much this one choice matters." | Initial · Renewal · Replacement |
| 3.5 | Step "About you — name and birth" | "Your name prints on the card exactly as typed — match your passport. List every other name you have used. Then birth date, and the places and countries USCIS asks for." | The card prints what you type |
| 3.6 | Step "About you — address and numbers" — highlight the Social Security question | "Mailing address: your card is mailed here, and USCIS mail is not forwarded. Then this question — do you want Social Security to issue you a card? Answer yes, and if your permit is approved, the card comes by mail. No office trip. And if you were ever issued a number, say so. If you never were, blank is the honest answer — never invent one." | Blank is honest. Invented is fraud. |
| 3.7 | Step "Your arrival and prior filings" | "Arrival details come from documents — your passport, your I-94 printout, your prior notices. And if you ever applied for a work permit before, disclose it, with the receipt numbers. USCIS has the records either way. This form measures candour." | Answer from documents |
| 3.8 | Step "Upload your evidence" — GOOD then BAD photo panels | "Your photo prints on the card. Good: white background, no glasses, taken within thirty days. Bad: a selfie, sunglasses, an old picture. A bad photo can hold up the whole card — retake it; it costs two minutes. Upload your category's proof with it." | The photo IS the card |
| 3.9 | Step "Review" | "Review in this order: category. Reason. Name. Address. A-Number. Then the uploads — is your category's proof actually attached? On this form, the expensive errors are the category, the reason, and the missing upload. Check those three twice." | Category · Reason · Uploads — twice |
| 3.10 | Step "Your statement and signature" | "You certify your answers are true, under penalty of perjury, and you sign by typing your full legal name. Interpreter or preparer helped? The form asks, and you declare it. Declared help is allowed." | Signing is a legal act |
| 3.11 | Step "STOP — the payment step" — camera holds, cursor still | "Stop. Payment is yours alone. Your own card, in your own account. We never see it, never type it, never hold it — and no payment ever happens inside a lesson. Know your fee line before filing day: a standalone online I-765 pays the standalone fee; an I-765 riding on a pending I-485 that was filed with its fee after April 1st, 2024 pays the lower concurrent fee. The Fee Schedule — Form G-1055 — is the final word. When YOUR payment clears in YOUR account, your confirmation carries your receipt number." | STOP — payment is yours alone |
| 3.12 | Step "Your receipt number" | "I-O-E, ten digits — on the confirmation screen, in your account, and on the I-797C notice. Enter it in NIPTEI, in the real receipt field, and record what USCIS shows you as it changes. Your tracker runs on real recorded notices — not a pretend live feed. Nobody has one of those before May 2027." | IOE + 10 digits → NIPTEI |
| 3.13 | Step "What happens next" | "Next: possibly a biometrics appointment — or USCIS reuses the ones it holds, and tells you so. Your Social Security card, if you asked, follows approval. And the permit itself arrives by mail — at the address you gave, which is why that address mattered. You have rehearsed the whole filing." | You are ready |

---

## VIDEO 4 — Form I-765, filing on PAPER

| Step | Visual | Narration (EN, verbatim) | On-screen text |
|------|--------|--------------------------|----------------|
| 4.0 | Lesson title card (I-765 Paper intro) | "Practice Filing Studio — training copy, not USCIS, example person throughout. The paper I-765. Edition discipline first: use ONLY the August 21st, 2025 edition. The September 15th, 2026 edition is NOT accepted — that warning is printed in our filing guide because it has already burned real filings." | ONLY the 08/21/25 edition |
| 4.1 | Step "Paper rules" | "Single-sided, black ink, capital letters, inside the boxes. Your category decides the fee, the evidence, and the mailing address — the address table is organised by category. Payment rides in the packet: G-1450 or G-1650. No checks." | Category = fee + evidence + address |
| 4.2 | Step "Part 1 — Reason for Applying" | "Part One, one box. 1-a: initial. 1-b: replacement — a card lost, stolen, damaged, or never received. 1-c: renewal — same category, card expiring. Renewing? File up to 180 days early, so you are never left unable to work." | 1.a Initial · 1.b Replacement · 1.c Renewal |
| 4.3 | Step "Part 2 — name block" | "Part Two opens with your full legal name — the name that prints on the card — then every other name you have used. Run out of lines? Part Six takes the rest. We will get there." | The card prints Item 1 |
| 4.4 | Step "Part 2 — address and facts" | "Mailing address — where the card will be mailed, and USCIS mail is not forwarded. Physical address if different. Phone, email, birth facts, citizenship. Work from documents, not memory." | USCIS mail is NOT forwarded |
| 4.5 | Step "Part 2 — numbers and ITEM 27" — camera pushes in on the Item 27 field | "And now the most important box on the form: Item 27 — your eligibility category, one character per box. c-9. a-12. c-8. This one item routes your fee, your evidence, and your decision. Write YOUR code — never a friend's. Near it: your A-Number if you have one, and the Social Security questions. Blank is honest. Invented is fraud." | ITEM 27 — the box that routes the case |
| 4.6 | Step "Part 2 — arrival and prior filings" | "Arrival and passport details from your documents. Prior work-permit applications: disclose every one, with receipt numbers where you have them. The employer block near the end is for STEM OPT only — everyone else leaves it alone." | STEM OPT block: not yours, leave it |
| 4.7 | Step "Parts 3–5" | "Part Three: your certification and your signature, in ink, dated. Part Four: your interpreter, if you had one. Part Five: your preparer, if you had one — clerical help, declared honestly. Unsigned means unfiled. Check before the envelope." | Sign Part 3 — in ink |
| 4.8 | Step "Part 6 — Additional Information" | "Part Six is the overflow, done properly: page number, part number, item number, then the extra answer — like this example, continuing a prior-filing history. Still out of room? Copy the Part Six page and include the copies, each labelled. Never the margins." | Overflow? Part 6 — labelled |
| 4.9 | Step "Evidence and photos" — GOOD/BAD panels | "Two identical two-by-two photos, taken within thirty days, your name and A-Number in light pencil on the back. Copies of your ID, your prior card for renewals, and your category's proof. Translations carry their signed certificates, directly behind the document they translate." | Photos within 30 days |
| 4.10 | Step "Assemble, 4 Gates, mail" | "Four gates. Right edition — August 21st, 2025. Right fee — your category's line on the Fee Schedule, on G-1450 or G-1650. Signed and complete — Part Three signed, Item 27 filled. Photos, translations, assembly — G-1145 on top for acceptance texts. Then mail it to the Direct Filing Address FOR YOUR CATEGORY, copied exactly on mailing day, with tracking." | The category IS the address |
| 4.11 | Step "Your receipt number" | "The I-797C arrives by mail — three letters, ten digits, at the top. Keep that notice: it proves the day USCIS received you, which matters for renewals and for the asylum clock. Enter the number in NIPTEI's real receipt field, and record what USCIS shows you from there. Your tracker tells the truth because you feed it truth." | I-797C → enter it in NIPTEI |
| 4.12 | Step "What happens next" | "Biometrics may follow — or USCIS reuses what it holds. Your Social Security card, if you consented, follows approval. The permit arrives by mail, never forwarded. You have now rehearsed the paper filing, box by box — including the box that matters most. Item 27. You are ready." | You are ready |

---

## After recording — the flip checklist (per form)

1. Video recorded from Studio screens only; PRACTICE banner in
   every frame; example person only; payment scene is a stop.
2. Captions match the narration verbatim; chapter markers at step
   titles.
3. Video published on the form's page and in the Studio lesson;
   verified playing end-to-end on desktop and phone.
4. ES/HT versions: only from pipeline-cleared scripts (rule 5).
   A form's Guided DIY may open in English when the EN video
   verifies; ES/HT video lessons follow their pipeline and are
   never announced before they exist.
5. The flip itself is founder-gated, per form. The
   per-form gate it needed is BUILT (Dec 12, 2026): Guided DIY
   is offered only for forms on the verified-video list
   `GUIDED_DIY_AVAILABLE_FORM_CODES` in lib/stripePrices.ts, and
   every surface (form-page ladder, pricing, catalog) plus
   Checkout reads that list — so I-90's video can never open
   Guided DIY for a form that has none. The flip is now exactly
   three steps: (a) the form's video is recorded and verified
   (items 1–4 above); (b) add the form's code to
   `GUIDED_DIY_AVAILABLE_FORM_CODES` — one line, no other code
   change; (c) push. This pack flips nothing.
6. Report the flip built / pushed / verified, per form.
