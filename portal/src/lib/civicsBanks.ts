// Civics question banks — the OFFICIAL USCIS study lists (Dec 11, 2026).
//
// Sources (checked Dec 11, 2026, against uscis.gov):
//  * 2008 test: USCIS "Civics (History and Government) Questions for the
//    Naturalization Test" (rev. 01/19) — the official 100 questions,
//    transcribed from USCIS's own published text file
//    (uscis.gov/sites/default/files/document/questions-and-answers/100q.txt).
//  * 2025 test: USCIS M-1778 (09/25), "128 Civics Questions and Answers
//    for the 2025 Civics Test". USCIS is implementing the 2025 test
//    under Executive Order 14161: an N-400 filed BEFORE Oct 20, 2025
//    takes the 2008 test; filed ON OR AFTER Oct 20, 2025 takes the
//    2025 test (uscis.gov "Study for the Test" / 2025 Civics Test pages).
//  * Reading / writing vocabulary: USCIS official vocabulary lists
//    (rev. 07/14), linked from the USCIS educators page.
//
// Honesty rules (locked):
//  * These are USCIS's own questions and accepted answers — public
//    official study material, reproduced for study. Wording follows
//    the official lists; nothing here is paraphrased into new claims.
//  * Answers that CHANGE with elections/appointments (President, Vice
//    President, Speaker, Chief Justice, the President's party, the
//    number of justices) are NOT hard-coded: the official lists
//    themselves point to the USCIS Civics Test Updates page, so those
//    entries carry answers: [] and a variesNote saying exactly that.
//    Answers that vary by where the applicant lives (senators,
//    representative, governor, capital) likewise carry the official
//    "answers will vary" note from the lists.
//  * 65/20 special consideration: applicants who are 65+ with 20+
//    years as a permanent resident study only the asterisked
//    questions (20 in each list) and may take the civics test in the
//    language of their choice; the officer asks 10, 6 correct passes.
//  * Practice sentences for the English reading/writing test are
//    platform-built ONLY from the official vocabulary words below and
//    are labelled as practice — USCIS does not publish the sentences.

export interface CivicsQuestion {
  /** Official question number in its list (1–100 or 1–128). */
  n: number;
  /** Official section heading the question sits under. */
  section: string;
  question: string;
  /** USCIS's accepted answers. Empty when the answer changes or
   *  varies by residence — see variesNote. */
  answers: string[];
  /** True when USCIS marks the question with an asterisk (65/20). */
  sixtyFiveTwenty: boolean;
  /** USCIS's own note for answers that change or vary. */
  variesNote?: string;
}

const TEST_UPDATES_NOTE =
  "USCIS does not print this answer in the study list because it can change with elections or appointments. Check the USCIS Civics Test Updates page (uscis.gov/citizenship/testupdates) and answer with the official serving at the time of your interview.";

const SENATORS_NOTE =
  "Answers will vary. [District of Columbia residents and residents of U.S. territories should answer that D.C. (or the territory where the applicant lives) has no U.S. Senators.] Look up your state's senators at senate.gov.";

const REPRESENTATIVE_NOTE =
  "Answers will vary. [Residents of territories with nonvoting Delegates or Resident Commissioners may provide the name of that Delegate or Commissioner. Also acceptable is any statement that the territory has no (voting) Representatives in Congress.] Look up yours at house.gov.";

const GOVERNOR_NOTE =
  "Answers will vary. [District of Columbia residents should answer that D.C. does not have a Governor.]";

const CAPITAL_NOTE =
  "Answers will vary. [District of Columbia residents should answer that D.C. is not a state and does not have a capital. Residents of U.S. territories should name the capital of the territory.]";

// ---------------------------------------------------------------------------
// The 2008 test — official 100 questions (USCIS rev. 01/19).
// Officer asks up to 10; 6 correct to pass.
// ---------------------------------------------------------------------------

const G2008_A = "American Government — Principles of American Democracy";
const G2008_B = "American Government — System of Government";
const G2008_C = "American Government — Rights and Responsibilities";
const H2008_A = "American History — Colonial Period and Independence";
const H2008_B = "American History — 1800s";
const H2008_C = "American History — Recent American History and Other Important Historical Information";
const I2008_A = "Integrated Civics — Geography";
const I2008_B = "Integrated Civics — Symbols";
const I2008_C = "Integrated Civics — Holidays";

export const CIVICS_2008: CivicsQuestion[] = [
  { n: 1, section: G2008_A, question: "What is the supreme law of the land?", answers: ["the Constitution"], sixtyFiveTwenty: false },
  { n: 2, section: G2008_A, question: "What does the Constitution do?", answers: ["sets up the government", "defines the government", "protects basic rights of Americans"], sixtyFiveTwenty: false },
  { n: 3, section: G2008_A, question: "The idea of self-government is in the first three words of the Constitution. What are these words?", answers: ["We the People"], sixtyFiveTwenty: false },
  { n: 4, section: G2008_A, question: "What is an amendment?", answers: ["a change (to the Constitution)", "an addition (to the Constitution)"], sixtyFiveTwenty: false },
  { n: 5, section: G2008_A, question: "What do we call the first ten amendments to the Constitution?", answers: ["the Bill of Rights"], sixtyFiveTwenty: false },
  { n: 6, section: G2008_A, question: "What is one right or freedom from the First Amendment?", answers: ["speech", "religion", "assembly", "press", "petition the government"], sixtyFiveTwenty: true },
  { n: 7, section: G2008_A, question: "How many amendments does the Constitution have?", answers: ["twenty-seven (27)"], sixtyFiveTwenty: false },
  { n: 8, section: G2008_A, question: "What did the Declaration of Independence do?", answers: ["announced our independence (from Great Britain)", "declared our independence (from Great Britain)", "said that the United States is free (from Great Britain)"], sixtyFiveTwenty: false },
  { n: 9, section: G2008_A, question: "What are two rights in the Declaration of Independence?", answers: ["life", "liberty", "pursuit of happiness"], sixtyFiveTwenty: false },
  { n: 10, section: G2008_A, question: "What is freedom of religion?", answers: ["You can practice any religion, or not practice a religion."], sixtyFiveTwenty: false },
  { n: 11, section: G2008_A, question: "What is the economic system in the United States?", answers: ["capitalist economy", "market economy"], sixtyFiveTwenty: true },
  { n: 12, section: G2008_A, question: "What is the “rule of law”?", answers: ["Everyone must follow the law.", "Leaders must obey the law.", "Government must obey the law.", "No one is above the law."], sixtyFiveTwenty: false },
  { n: 13, section: G2008_B, question: "Name one branch or part of the government.", answers: ["Congress", "legislative", "President", "executive", "the courts", "judicial"], sixtyFiveTwenty: true },
  { n: 14, section: G2008_B, question: "What stops one branch of government from becoming too powerful?", answers: ["checks and balances", "separation of powers"], sixtyFiveTwenty: false },
  { n: 15, section: G2008_B, question: "Who is in charge of the executive branch?", answers: ["the President"], sixtyFiveTwenty: false },
  { n: 16, section: G2008_B, question: "Who makes federal laws?", answers: ["Congress", "Senate and House (of Representatives)", "(U.S. or national) legislature"], sixtyFiveTwenty: false },
  { n: 17, section: G2008_B, question: "What are the two parts of the U.S. Congress?", answers: ["the Senate and House (of Representatives)"], sixtyFiveTwenty: true },
  { n: 18, section: G2008_B, question: "How many U.S. Senators are there?", answers: ["one hundred (100)"], sixtyFiveTwenty: false },
  { n: 19, section: G2008_B, question: "We elect a U.S. Senator for how many years?", answers: ["six (6)"], sixtyFiveTwenty: false },
  { n: 20, section: G2008_B, question: "Who is one of your state's U.S. Senators now?", answers: [], sixtyFiveTwenty: true, variesNote: SENATORS_NOTE },
  { n: 21, section: G2008_B, question: "The House of Representatives has how many voting members?", answers: ["four hundred thirty-five (435)"], sixtyFiveTwenty: false },
  { n: 22, section: G2008_B, question: "We elect a U.S. Representative for how many years?", answers: ["two (2)"], sixtyFiveTwenty: false },
  { n: 23, section: G2008_B, question: "Name your U.S. Representative.", answers: [], sixtyFiveTwenty: false, variesNote: REPRESENTATIVE_NOTE },
  { n: 24, section: G2008_B, question: "Who does a U.S. Senator represent?", answers: ["all people of the state"], sixtyFiveTwenty: false },
  { n: 25, section: G2008_B, question: "Why do some states have more Representatives than other states?", answers: ["(because of) the state's population", "(because) they have more people", "(because) some states have more people"], sixtyFiveTwenty: false },
  { n: 26, section: G2008_B, question: "We elect a President for how many years?", answers: ["four (4)"], sixtyFiveTwenty: false },
  { n: 27, section: G2008_B, question: "In what month do we vote for President?", answers: ["November"], sixtyFiveTwenty: true },
  { n: 28, section: G2008_B, question: "What is the name of the President of the United States now?", answers: [], sixtyFiveTwenty: true, variesNote: TEST_UPDATES_NOTE },
  { n: 29, section: G2008_B, question: "What is the name of the Vice President of the United States now?", answers: [], sixtyFiveTwenty: false, variesNote: TEST_UPDATES_NOTE },
  { n: 30, section: G2008_B, question: "If the President can no longer serve, who becomes President?", answers: ["the Vice President"], sixtyFiveTwenty: false },
  { n: 31, section: G2008_B, question: "If both the President and the Vice President can no longer serve, who becomes President?", answers: ["the Speaker of the House"], sixtyFiveTwenty: false },
  { n: 32, section: G2008_B, question: "Who is the Commander in Chief of the military?", answers: ["the President"], sixtyFiveTwenty: false },
  { n: 33, section: G2008_B, question: "Who signs bills to become laws?", answers: ["the President"], sixtyFiveTwenty: false },
  { n: 34, section: G2008_B, question: "Who vetoes bills?", answers: ["the President"], sixtyFiveTwenty: false },
  { n: 35, section: G2008_B, question: "What does the President's Cabinet do?", answers: ["advises the President"], sixtyFiveTwenty: false },
  { n: 36, section: G2008_B, question: "What are two Cabinet-level positions?", answers: ["Secretary of Agriculture", "Secretary of Commerce", "Secretary of Defense", "Secretary of Education", "Secretary of Energy", "Secretary of Health and Human Services", "Secretary of Homeland Security", "Secretary of Housing and Urban Development", "Secretary of the Interior", "Secretary of Labor", "Secretary of State", "Secretary of Transportation", "Secretary of the Treasury", "Secretary of Veterans Affairs", "Attorney General", "Vice President"], sixtyFiveTwenty: false },
  { n: 37, section: G2008_B, question: "What does the judicial branch do?", answers: ["reviews laws", "explains laws", "resolves disputes (disagreements)", "decides if a law goes against the Constitution"], sixtyFiveTwenty: false },
  { n: 38, section: G2008_B, question: "What is the highest court in the United States?", answers: ["the Supreme Court"], sixtyFiveTwenty: false },
  { n: 39, section: G2008_B, question: "How many justices are on the Supreme Court?", answers: [], sixtyFiveTwenty: false, variesNote: TEST_UPDATES_NOTE },
  { n: 40, section: G2008_B, question: "Who is the Chief Justice of the United States now?", answers: [], sixtyFiveTwenty: false, variesNote: TEST_UPDATES_NOTE },
  { n: 41, section: G2008_B, question: "Under our Constitution, some powers belong to the federal government. What is one power of the federal government?", answers: ["to print money", "to declare war", "to create an army", "to make treaties"], sixtyFiveTwenty: false },
  { n: 42, section: G2008_B, question: "Under our Constitution, some powers belong to the states. What is one power of the states?", answers: ["provide schooling and education", "provide protection (police)", "provide safety (fire departments)", "give a driver's license", "approve zoning and land use"], sixtyFiveTwenty: false },
  { n: 43, section: G2008_B, question: "Who is the Governor of your state now?", answers: [], sixtyFiveTwenty: false, variesNote: GOVERNOR_NOTE },
  { n: 44, section: G2008_B, question: "What is the capital of your state?", answers: [], sixtyFiveTwenty: true, variesNote: CAPITAL_NOTE },
  { n: 45, section: G2008_B, question: "What are the two major political parties in the United States?", answers: ["Democratic and Republican"], sixtyFiveTwenty: true },
  { n: 46, section: G2008_B, question: "What is the political party of the President now?", answers: [], sixtyFiveTwenty: false, variesNote: TEST_UPDATES_NOTE },
  { n: 47, section: G2008_B, question: "What is the name of the Speaker of the House of Representatives now?", answers: [], sixtyFiveTwenty: false, variesNote: TEST_UPDATES_NOTE },
  { n: 48, section: G2008_C, question: "There are four amendments to the Constitution about who can vote. Describe one of them.", answers: ["Citizens eighteen (18) and older (can vote).", "You don't have to pay (a poll tax) to vote.", "Any citizen can vote. (Women and men can vote.)", "A male citizen of any race (can vote)."], sixtyFiveTwenty: false },
  { n: 49, section: G2008_C, question: "What is one responsibility that is only for United States citizens?", answers: ["serve on a jury", "vote in a federal election"], sixtyFiveTwenty: true },
  { n: 50, section: G2008_C, question: "Name one right only for United States citizens.", answers: ["vote in a federal election", "run for federal office"], sixtyFiveTwenty: false },
  { n: 51, section: G2008_C, question: "What are two rights of everyone living in the United States?", answers: ["freedom of expression", "freedom of speech", "freedom of assembly", "freedom to petition the government", "freedom of religion", "the right to bear arms"], sixtyFiveTwenty: false },
  { n: 52, section: G2008_C, question: "What do we show loyalty to when we say the Pledge of Allegiance?", answers: ["the United States", "the flag"], sixtyFiveTwenty: false },
  { n: 53, section: G2008_C, question: "What is one promise you make when you become a United States citizen?", answers: ["give up loyalty to other countries", "defend the Constitution and laws of the United States", "obey the laws of the United States", "serve in the U.S. military (if needed)", "serve (do important work for) the nation (if needed)", "be loyal to the United States"], sixtyFiveTwenty: false },
  { n: 54, section: G2008_C, question: "How old do citizens have to be to vote for President?", answers: ["eighteen (18) and older"], sixtyFiveTwenty: true },
  { n: 55, section: G2008_C, question: "What are two ways that Americans can participate in their democracy?", answers: ["vote", "join a political party", "help with a campaign", "join a civic group", "join a community group", "give an elected official your opinion on an issue", "call Senators and Representatives", "publicly support or oppose an issue or policy", "run for office", "write to a newspaper"], sixtyFiveTwenty: false },
  { n: 56, section: G2008_C, question: "When is the last day you can send in federal income tax forms?", answers: ["April 15"], sixtyFiveTwenty: true },
  { n: 57, section: G2008_C, question: "When must all men register for the Selective Service?", answers: ["at age eighteen (18)", "between eighteen (18) and twenty-six (26)"], sixtyFiveTwenty: false },
  { n: 58, section: H2008_A, question: "What is one reason colonists came to America?", answers: ["freedom", "political liberty", "religious freedom", "economic opportunity", "practice their religion", "escape persecution"], sixtyFiveTwenty: false },
  { n: 59, section: H2008_A, question: "Who lived in America before the Europeans arrived?", answers: ["American Indians", "Native Americans"], sixtyFiveTwenty: false },
  { n: 60, section: H2008_A, question: "What group of people was taken to America and sold as slaves?", answers: ["Africans", "people from Africa"], sixtyFiveTwenty: false },
  { n: 61, section: H2008_A, question: "Why did the colonists fight the British?", answers: ["because of high taxes (taxation without representation)", "because the British army stayed in their houses (boarding, quartering)", "because they didn't have self-government"], sixtyFiveTwenty: false },
  { n: 62, section: H2008_A, question: "Who wrote the Declaration of Independence?", answers: ["(Thomas) Jefferson"], sixtyFiveTwenty: false },
  { n: 63, section: H2008_A, question: "When was the Declaration of Independence adopted?", answers: ["July 4, 1776"], sixtyFiveTwenty: false },
  { n: 64, section: H2008_A, question: "There were 13 original states. Name three.", answers: ["New Hampshire", "Massachusetts", "Rhode Island", "Connecticut", "New York", "New Jersey", "Pennsylvania", "Delaware", "Maryland", "Virginia", "North Carolina", "South Carolina", "Georgia"], sixtyFiveTwenty: false },
  { n: 65, section: H2008_A, question: "What happened at the Constitutional Convention?", answers: ["The Constitution was written.", "The Founding Fathers wrote the Constitution."], sixtyFiveTwenty: false },
  { n: 66, section: H2008_A, question: "When was the Constitution written?", answers: ["1787"], sixtyFiveTwenty: false },
  { n: 67, section: H2008_A, question: "The Federalist Papers supported the passage of the U.S. Constitution. Name one of the writers.", answers: ["(James) Madison", "(Alexander) Hamilton", "(John) Jay", "Publius"], sixtyFiveTwenty: false },
  { n: 68, section: H2008_A, question: "What is one thing Benjamin Franklin is famous for?", answers: ["U.S. diplomat", "oldest member of the Constitutional Convention", "first Postmaster General of the United States", "writer of “Poor Richard's Almanac”", "started the first free libraries"], sixtyFiveTwenty: false },
  { n: 69, section: H2008_A, question: "Who is the “Father of Our Country”?", answers: ["(George) Washington"], sixtyFiveTwenty: false },
  { n: 70, section: H2008_A, question: "Who was the first President?", answers: ["(George) Washington"], sixtyFiveTwenty: true },
  { n: 71, section: H2008_B, question: "What territory did the United States buy from France in 1803?", answers: ["the Louisiana Territory", "Louisiana"], sixtyFiveTwenty: false },
  { n: 72, section: H2008_B, question: "Name one war fought by the United States in the 1800s.", answers: ["War of 1812", "Mexican-American War", "Civil War", "Spanish-American War"], sixtyFiveTwenty: false },
  { n: 73, section: H2008_B, question: "Name the U.S. war between the North and the South.", answers: ["the Civil War", "the War between the States"], sixtyFiveTwenty: false },
  { n: 74, section: H2008_B, question: "Name one problem that led to the Civil War.", answers: ["slavery", "economic reasons", "states' rights"], sixtyFiveTwenty: false },
  { n: 75, section: H2008_B, question: "What was one important thing that Abraham Lincoln did?", answers: ["freed the slaves (Emancipation Proclamation)", "saved (or preserved) the Union", "led the United States during the Civil War"], sixtyFiveTwenty: true },
  { n: 76, section: H2008_B, question: "What did the Emancipation Proclamation do?", answers: ["freed the slaves", "freed slaves in the Confederacy", "freed slaves in the Confederate states", "freed slaves in most Southern states"], sixtyFiveTwenty: false },
  { n: 77, section: H2008_B, question: "What did Susan B. Anthony do?", answers: ["fought for women's rights", "fought for civil rights"], sixtyFiveTwenty: false },
  { n: 78, section: H2008_C, question: "Name one war fought by the United States in the 1900s.", answers: ["World War I", "World War II", "Korean War", "Vietnam War", "(Persian) Gulf War"], sixtyFiveTwenty: true },
  { n: 79, section: H2008_C, question: "Who was President during World War I?", answers: ["(Woodrow) Wilson"], sixtyFiveTwenty: false },
  { n: 80, section: H2008_C, question: "Who was President during the Great Depression and World War II?", answers: ["(Franklin) Roosevelt"], sixtyFiveTwenty: false },
  { n: 81, section: H2008_C, question: "Who did the United States fight in World War II?", answers: ["Japan, Germany, and Italy"], sixtyFiveTwenty: false },
  { n: 82, section: H2008_C, question: "Before he was President, Eisenhower was a general. What war was he in?", answers: ["World War II"], sixtyFiveTwenty: false },
  { n: 83, section: H2008_C, question: "During the Cold War, what was the main concern of the United States?", answers: ["Communism"], sixtyFiveTwenty: false },
  { n: 84, section: H2008_C, question: "What movement tried to end racial discrimination?", answers: ["civil rights (movement)"], sixtyFiveTwenty: false },
  { n: 85, section: H2008_C, question: "What did Martin Luther King, Jr. do?", answers: ["fought for civil rights", "worked for equality for all Americans"], sixtyFiveTwenty: true },
  { n: 86, section: H2008_C, question: "What major event happened on September 11, 2001, in the United States?", answers: ["Terrorists attacked the United States."], sixtyFiveTwenty: false },
  { n: 87, section: H2008_C, question: "Name one American Indian tribe in the United States.", answers: ["Cherokee", "Navajo", "Sioux", "Chippewa", "Choctaw", "Pueblo", "Apache", "Iroquois", "Creek", "Blackfeet", "Seminole", "Cheyenne", "Arawak", "Shawnee", "Mohegan", "Huron", "Oneida", "Lakota", "Crow", "Teton", "Hopi", "Inuit"], sixtyFiveTwenty: false },
  { n: 88, section: I2008_A, question: "Name one of the two longest rivers in the United States.", answers: ["Missouri (River)", "Mississippi (River)"], sixtyFiveTwenty: false },
  { n: 89, section: I2008_A, question: "What ocean is on the West Coast of the United States?", answers: ["Pacific (Ocean)"], sixtyFiveTwenty: false },
  { n: 90, section: I2008_A, question: "What ocean is on the East Coast of the United States?", answers: ["Atlantic (Ocean)"], sixtyFiveTwenty: false },
  { n: 91, section: I2008_A, question: "Name one U.S. territory.", answers: ["Puerto Rico", "U.S. Virgin Islands", "American Samoa", "Northern Mariana Islands", "Guam"], sixtyFiveTwenty: false },
  { n: 92, section: I2008_A, question: "Name one state that borders Canada.", answers: ["Maine", "New Hampshire", "Vermont", "New York", "Pennsylvania", "Ohio", "Michigan", "Minnesota", "North Dakota", "Montana", "Idaho", "Washington", "Alaska"], sixtyFiveTwenty: false },
  { n: 93, section: I2008_A, question: "Name one state that borders Mexico.", answers: ["California", "Arizona", "New Mexico", "Texas"], sixtyFiveTwenty: false },
  { n: 94, section: I2008_A, question: "What is the capital of the United States?", answers: ["Washington, D.C."], sixtyFiveTwenty: true },
  { n: 95, section: I2008_A, question: "Where is the Statue of Liberty?", answers: ["New York (Harbor)", "Liberty Island", "New Jersey (also acceptable)", "near New York City (also acceptable)", "on the Hudson (River) (also acceptable)"], sixtyFiveTwenty: true },
  { n: 96, section: I2008_B, question: "Why does the flag have 13 stripes?", answers: ["because there were 13 original colonies", "because the stripes represent the original colonies"], sixtyFiveTwenty: false },
  { n: 97, section: I2008_B, question: "Why does the flag have 50 stars?", answers: ["because there is one star for each state", "because each star represents a state", "because there are 50 states"], sixtyFiveTwenty: true },
  { n: 98, section: I2008_B, question: "What is the name of the national anthem?", answers: ["The Star-Spangled Banner"], sixtyFiveTwenty: false },
  { n: 99, section: I2008_C, question: "When do we celebrate Independence Day?", answers: ["July 4"], sixtyFiveTwenty: true },
  { n: 100, section: I2008_C, question: "Name two national U.S. holidays.", answers: ["New Year's Day", "Martin Luther King, Jr. Day", "Presidents' Day", "Memorial Day", "Independence Day", "Labor Day", "Columbus Day", "Veterans Day", "Thanksgiving", "Christmas"], sixtyFiveTwenty: false },
];

// ---------------------------------------------------------------------------
// The 2025 test — official 128 questions (USCIS M-1778, 09/25).
// Officer asks up to 20; 12 correct to pass. Applies to N-400
// applications filed on or after Oct 20, 2025.
// ---------------------------------------------------------------------------

const G2025_A = "American Government — Principles of American Government";
const G2025_B = "American Government — System of Government";
const G2025_C = "American Government — Rights and Responsibilities";
const H2025_A = "American History — Colonial Period and Independence";
const H2025_B = "American History — 1800s";
const H2025_C = "American History — Recent American History and Other Important Historical Information";
const S2025_A = "Symbols and Holidays — Symbols";
const S2025_B = "Symbols and Holidays — Holidays";

export const CIVICS_2025: CivicsQuestion[] = [
  { n: 1, section: G2025_A, question: "What is the form of government of the United States?", answers: ["Republic", "Constitution-based federal republic", "Representative democracy"], sixtyFiveTwenty: false },
  { n: 2, section: G2025_A, question: "What is the supreme law of the land?", answers: ["(U.S.) Constitution"], sixtyFiveTwenty: true },
  { n: 3, section: G2025_A, question: "Name one thing the U.S. Constitution does.", answers: ["Forms the government", "Defines powers of government", "Defines the parts of government", "Protects the rights of the people"], sixtyFiveTwenty: false },
  { n: 4, section: G2025_A, question: "The U.S. Constitution starts with the words “We the People.” What does “We the People” mean?", answers: ["Self-government", "Popular sovereignty", "Consent of the governed", "People should govern themselves", "(Example of) social contract"], sixtyFiveTwenty: false },
  { n: 5, section: G2025_A, question: "How are changes made to the U.S. Constitution?", answers: ["Amendments", "The amendment process"], sixtyFiveTwenty: false },
  { n: 6, section: G2025_A, question: "What does the Bill of Rights protect?", answers: ["(The basic) rights of Americans", "(The basic) rights of people living in the United States"], sixtyFiveTwenty: false },
  { n: 7, section: G2025_A, question: "How many amendments does the U.S. Constitution have?", answers: ["Twenty-seven (27)"], sixtyFiveTwenty: true },
  { n: 8, section: G2025_A, question: "Why is the Declaration of Independence important?", answers: ["It says America is free from British control.", "It says all people are created equal.", "It identifies inherent rights.", "It identifies individual freedoms."], sixtyFiveTwenty: false },
  { n: 9, section: G2025_A, question: "What founding document said the American colonies were free from Britain?", answers: ["Declaration of Independence"], sixtyFiveTwenty: false },
  { n: 10, section: G2025_A, question: "Name two important ideas from the Declaration of Independence and the U.S. Constitution.", answers: ["Equality", "Liberty", "Social contract", "Natural rights", "Limited government", "Self-government"], sixtyFiveTwenty: false },
  { n: 11, section: G2025_A, question: "The words “Life, Liberty, and the pursuit of Happiness” are in what founding document?", answers: ["Declaration of Independence"], sixtyFiveTwenty: false },
  { n: 12, section: G2025_A, question: "What is the economic system of the United States?", answers: ["Capitalism", "Free market economy"], sixtyFiveTwenty: true },
  { n: 13, section: G2025_A, question: "What is the rule of law?", answers: ["Everyone must follow the law.", "Leaders must obey the law.", "Government must obey the law.", "No one is above the law."], sixtyFiveTwenty: false },
  { n: 14, section: G2025_A, question: "Many documents influenced the U.S. Constitution. Name one.", answers: ["Declaration of Independence", "Articles of Confederation", "Federalist Papers", "Anti-Federalist Papers", "Virginia Declaration of Rights", "Fundamental Orders of Connecticut", "Mayflower Compact", "Iroquois Great Law of Peace"], sixtyFiveTwenty: false },
  { n: 15, section: G2025_A, question: "There are three branches of government. Why?", answers: ["So one part does not become too powerful", "Checks and balances", "Separation of powers"], sixtyFiveTwenty: false },
  { n: 16, section: G2025_B, question: "Name the three branches of government.", answers: ["Legislative, executive, and judicial", "Congress, president, and the courts"], sixtyFiveTwenty: false },
  { n: 17, section: G2025_B, question: "The President of the United States is in charge of which branch of government?", answers: ["Executive branch"], sixtyFiveTwenty: false },
  { n: 18, section: G2025_B, question: "What part of the federal government writes laws?", answers: ["(U.S.) Congress", "(U.S. or national) legislature", "Legislative branch"], sixtyFiveTwenty: false },
  { n: 19, section: G2025_B, question: "What are the two parts of the U.S. Congress?", answers: ["Senate and House (of Representatives)"], sixtyFiveTwenty: false },
  { n: 20, section: G2025_B, question: "Name one power of the U.S. Congress.", answers: ["Writes laws", "Declares war", "Makes the federal budget"], sixtyFiveTwenty: true },
  { n: 21, section: G2025_B, question: "How many U.S. senators are there?", answers: ["One hundred (100)"], sixtyFiveTwenty: false },
  { n: 22, section: G2025_B, question: "How long is a term for a U.S. senator?", answers: ["Six (6) years"], sixtyFiveTwenty: false },
  { n: 23, section: G2025_B, question: "Who is one of your state's U.S. senators now?", answers: [], sixtyFiveTwenty: false, variesNote: SENATORS_NOTE },
  { n: 24, section: G2025_B, question: "How many voting members are in the House of Representatives?", answers: ["Four hundred thirty-five (435)"], sixtyFiveTwenty: false },
  { n: 25, section: G2025_B, question: "How long is a term for a member of the House of Representatives?", answers: ["Two (2) years"], sixtyFiveTwenty: false },
  { n: 26, section: G2025_B, question: "Why do U.S. representatives serve shorter terms than U.S. senators?", answers: ["To more closely follow public opinion"], sixtyFiveTwenty: false },
  { n: 27, section: G2025_B, question: "How many senators does each state have?", answers: ["Two (2)"], sixtyFiveTwenty: false },
  { n: 28, section: G2025_B, question: "Why does each state have two senators?", answers: ["Equal representation (for small states)", "The Great Compromise (Connecticut Compromise)"], sixtyFiveTwenty: false },
  { n: 29, section: G2025_B, question: "Name your U.S. representative.", answers: [], sixtyFiveTwenty: false, variesNote: REPRESENTATIVE_NOTE },
  { n: 30, section: G2025_B, question: "What is the name of the Speaker of the House of Representatives now?", answers: [], sixtyFiveTwenty: true, variesNote: TEST_UPDATES_NOTE },
  { n: 31, section: G2025_B, question: "Who does a U.S. senator represent?", answers: ["Citizens of their state", "People of their state"], sixtyFiveTwenty: false },
  { n: 32, section: G2025_B, question: "Who elects U.S. senators?", answers: ["Citizens from their state"], sixtyFiveTwenty: false },
  { n: 33, section: G2025_B, question: "Who does a member of the House of Representatives represent?", answers: ["Citizens in their (congressional) district", "Citizens in their district", "People from their (congressional) district", "People in their district"], sixtyFiveTwenty: false },
  { n: 34, section: G2025_B, question: "Who elects members of the House of Representatives?", answers: ["Citizens from their (congressional) district"], sixtyFiveTwenty: false },
  { n: 35, section: G2025_B, question: "Some states have more representatives than other states. Why?", answers: ["(Because of) the state's population", "(Because) they have more people", "(Because) some states have more people"], sixtyFiveTwenty: false },
  { n: 36, section: G2025_B, question: "The President of the United States is elected for how many years?", answers: ["Four (4) years"], sixtyFiveTwenty: true },
  { n: 37, section: G2025_B, question: "The President of the United States can serve only two terms. Why?", answers: ["(Because of) the 22nd Amendment", "To keep the president from becoming too powerful"], sixtyFiveTwenty: false },
  { n: 38, section: G2025_B, question: "What is the name of the President of the United States now?", answers: [], sixtyFiveTwenty: true, variesNote: TEST_UPDATES_NOTE },
  { n: 39, section: G2025_B, question: "What is the name of the Vice President of the United States now?", answers: [], sixtyFiveTwenty: true, variesNote: TEST_UPDATES_NOTE },
  { n: 40, section: G2025_B, question: "If the president can no longer serve, who becomes president?", answers: ["The Vice President (of the United States)"], sixtyFiveTwenty: false },
  { n: 41, section: G2025_B, question: "Name one power of the president.", answers: ["Signs bills into law", "Vetoes bills", "Enforces laws", "Commander in Chief (of the military)", "Chief diplomat", "Appoints federal judges"], sixtyFiveTwenty: false },
  { n: 42, section: G2025_B, question: "Who is Commander in Chief of the U.S. military?", answers: ["The President (of the United States)"], sixtyFiveTwenty: false },
  { n: 43, section: G2025_B, question: "Who signs bills to become laws?", answers: ["The President (of the United States)"], sixtyFiveTwenty: false },
  { n: 44, section: G2025_B, question: "Who vetoes bills?", answers: ["The President (of the United States)"], sixtyFiveTwenty: true },
  { n: 45, section: G2025_B, question: "Who appoints federal judges?", answers: ["The President (of the United States)"], sixtyFiveTwenty: false },
  { n: 46, section: G2025_B, question: "The executive branch has many parts. Name one.", answers: ["President (of the United States)", "Cabinet", "Federal departments and agencies"], sixtyFiveTwenty: false },
  { n: 47, section: G2025_B, question: "What does the President's Cabinet do?", answers: ["Advises the President (of the United States)"], sixtyFiveTwenty: false },
  { n: 48, section: G2025_B, question: "What are two Cabinet-level positions?", answers: ["Attorney General", "Secretary of Agriculture", "Secretary of Commerce", "Secretary of Education", "Secretary of Energy", "Secretary of Health and Human Services", "Secretary of Homeland Security", "Secretary of Housing and Urban Development", "Secretary of the Interior", "Secretary of Labor", "Secretary of State", "Secretary of Transportation", "Secretary of the Treasury", "Secretary of Veterans Affairs", "Secretary of War (Defense)", "Vice-President", "Administrator of the Environmental Protection Agency", "Administrator of the Small Business Administration", "Director of the Central Intelligence Agency", "Director of the Office of Management and Budget", "Director of National Intelligence", "United States Trade Representative"], sixtyFiveTwenty: false },
  { n: 49, section: G2025_B, question: "Why is the Electoral College important?", answers: ["It decides who is elected president.", "It provides a compromise between the popular election of the president and congressional selection."], sixtyFiveTwenty: false },
  { n: 50, section: G2025_B, question: "What is one part of the judicial branch?", answers: ["Supreme Court", "Federal Courts"], sixtyFiveTwenty: false },
  { n: 51, section: G2025_B, question: "What does the judicial branch do?", answers: ["Reviews laws", "Explains laws", "Resolves disputes (disagreements) about the law", "Decides if a law goes against the (U.S.) Constitution"], sixtyFiveTwenty: false },
  { n: 52, section: G2025_B, question: "What is the highest court in the United States?", answers: ["Supreme Court"], sixtyFiveTwenty: true },
  { n: 53, section: G2025_B, question: "How many seats are on the Supreme Court?", answers: ["Nine (9)"], sixtyFiveTwenty: false },
  { n: 54, section: G2025_B, question: "How many Supreme Court justices are usually needed to decide a case?", answers: ["Five (5)"], sixtyFiveTwenty: false },
  { n: 55, section: G2025_B, question: "How long do Supreme Court justices serve?", answers: ["(For) life", "Lifetime appointment", "(Until) retirement"], sixtyFiveTwenty: false },
  { n: 56, section: G2025_B, question: "Supreme Court justices serve for life. Why?", answers: ["To be independent (of politics)", "To limit outside (political) influence"], sixtyFiveTwenty: false },
  { n: 57, section: G2025_B, question: "Who is the Chief Justice of the United States now?", answers: [], sixtyFiveTwenty: false, variesNote: TEST_UPDATES_NOTE },
  { n: 58, section: G2025_B, question: "Name one power that is only for the federal government.", answers: ["Print paper money", "Mint coins", "Declare war", "Create an army", "Make treaties", "Set foreign policy"], sixtyFiveTwenty: false },
  { n: 59, section: G2025_B, question: "Name one power that is only for the states.", answers: ["Provide schooling and education", "Provide protection (police)", "Provide safety (fire departments)", "Give a driver's license", "Approve zoning and land use"], sixtyFiveTwenty: false },
  { n: 60, section: G2025_B, question: "What is the purpose of the 10th Amendment?", answers: ["(It states that the) powers not given to the federal government belong to the states or to the people."], sixtyFiveTwenty: false },
  { n: 61, section: G2025_B, question: "Who is the governor of your state now?", answers: [], sixtyFiveTwenty: true, variesNote: GOVERNOR_NOTE },
  { n: 62, section: G2025_B, question: "What is the capital of your state?", answers: [], sixtyFiveTwenty: false, variesNote: CAPITAL_NOTE },
  { n: 63, section: G2025_C, question: "There are four amendments to the U.S. Constitution about who can vote. Describe one of them.", answers: ["Citizens eighteen (18) and older (can vote).", "You don't have to pay (a poll tax) to vote.", "Any citizen can vote. (Women and men can vote.)", "A male citizen of any race (can vote)."], sixtyFiveTwenty: false },
  { n: 64, section: G2025_C, question: "Who can vote in federal elections, run for federal office, and serve on a jury in the United States?", answers: ["Citizens", "Citizens of the United States", "U.S. citizens"], sixtyFiveTwenty: false },
  { n: 65, section: G2025_C, question: "What are three rights of everyone living in the United States?", answers: ["Freedom of expression", "Freedom of speech", "Freedom of assembly", "Freedom to petition the government", "Freedom of religion", "The right to bear arms"], sixtyFiveTwenty: false },
  { n: 66, section: G2025_C, question: "What do we show loyalty to when we say the Pledge of Allegiance?", answers: ["The United States", "The flag"], sixtyFiveTwenty: true },
  { n: 67, section: G2025_C, question: "Name two promises that new citizens make in the Oath of Allegiance.", answers: ["Give up loyalty to other countries", "Defend the (U.S.) Constitution", "Obey the laws of the United States", "Serve in the military (if needed)", "Serve (help, do important work for) the nation (if needed)", "Be loyal to the United States"], sixtyFiveTwenty: false },
  { n: 68, section: G2025_C, question: "How can people become United States citizens?", answers: ["Be born in the United States, under the conditions set by the 14th Amendment", "Naturalize", "Derive citizenship (under conditions set by Congress)"], sixtyFiveTwenty: false },
  { n: 69, section: G2025_C, question: "What are two examples of civic participation in the United States?", answers: ["Vote", "Run for office", "Join a political party", "Help with a campaign", "Join a civic group", "Join a community group", "Give an elected official your opinion (on an issue)", "Contact elected officials", "Support or oppose an issue or policy", "Write to a newspaper"], sixtyFiveTwenty: false },
  { n: 70, section: G2025_C, question: "What is one way Americans can serve their country?", answers: ["Vote", "Pay taxes", "Obey the law", "Serve in the military", "Run for office", "Work for local, state, or federal government"], sixtyFiveTwenty: false },
  { n: 71, section: G2025_C, question: "Why is it important to pay federal taxes?", answers: ["Required by law", "All people pay to fund the federal government", "Required by the (U.S.) Constitution (16th Amendment)", "Civic duty"], sixtyFiveTwenty: false },
  { n: 72, section: G2025_C, question: "It is important for all men age 18 through 25 to register for the Selective Service. Name one reason why.", answers: ["Required by law", "Civic duty", "Makes the draft fair, if needed"], sixtyFiveTwenty: false },
  { n: 73, section: H2025_A, question: "The colonists came to America for many reasons. Name one.", answers: ["Freedom", "Political liberty", "Religious freedom", "Economic opportunity", "Escape persecution"], sixtyFiveTwenty: false },
  { n: 74, section: H2025_A, question: "Who lived in America before the Europeans arrived?", answers: ["American Indians", "Native Americans"], sixtyFiveTwenty: true },
  { n: 75, section: H2025_A, question: "What group of people was taken and sold as slaves?", answers: ["Africans", "People from Africa"], sixtyFiveTwenty: false },
  { n: 76, section: H2025_A, question: "What war did the Americans fight to win independence from Britain?", answers: ["American Revolution", "The (American) Revolutionary War", "War for (American) Independence"], sixtyFiveTwenty: false },
  { n: 77, section: H2025_A, question: "Name one reason why the Americans declared independence from Britain.", answers: ["High taxes", "Taxation without representation", "British soldiers stayed in Americans' houses (boarding, quartering)", "They did not have self-government", "Boston Massacre", "Boston Tea Party (Tea Act)", "Stamp Act", "Sugar Act", "Townshend Acts", "Intolerable (Coercive) Acts"], sixtyFiveTwenty: false },
  { n: 78, section: H2025_A, question: "Who wrote the Declaration of Independence?", answers: ["(Thomas) Jefferson"], sixtyFiveTwenty: true },
  { n: 79, section: H2025_A, question: "When was the Declaration of Independence adopted?", answers: ["July 4, 1776"], sixtyFiveTwenty: false },
  { n: 80, section: H2025_A, question: "The American Revolution had many important events. Name one.", answers: ["(Battle of) Bunker Hill", "Declaration of Independence", "Washington Crossing the Delaware (Battle of Trenton)", "(Battle of) Saratoga", "Valley Forge (Encampment)", "(Battle of) Yorktown (British surrender at Yorktown)"], sixtyFiveTwenty: false },
  { n: 81, section: H2025_A, question: "There were 13 original states. Name five.", answers: ["New Hampshire", "Massachusetts", "Rhode Island", "Connecticut", "New York", "New Jersey", "Pennsylvania", "Delaware", "Maryland", "Virginia", "North Carolina", "South Carolina", "Georgia"], sixtyFiveTwenty: false },
  { n: 82, section: H2025_A, question: "What founding document was written in 1787?", answers: ["(U.S.) Constitution"], sixtyFiveTwenty: false },
  { n: 83, section: H2025_A, question: "The Federalist Papers supported the passage of the U.S. Constitution. Name one of the writers.", answers: ["(James) Madison", "(Alexander) Hamilton", "(John) Jay", "Publius"], sixtyFiveTwenty: false },
  { n: 84, section: H2025_A, question: "Why were the Federalist Papers important?", answers: ["They helped people understand the (U.S.) Constitution.", "They supported passing the (U.S.) Constitution."], sixtyFiveTwenty: false },
  { n: 85, section: H2025_A, question: "Benjamin Franklin is famous for many things. Name one.", answers: ["Founded the first free public libraries", "First Postmaster General of the United States", "Helped write the Declaration of Independence", "Inventor", "U.S. diplomat"], sixtyFiveTwenty: false },
  { n: 86, section: H2025_A, question: "George Washington is famous for many things. Name one.", answers: ["“Father of Our Country”", "First president of the United States", "General of the Continental Army", "President of the Constitutional Convention"], sixtyFiveTwenty: true },
  { n: 87, section: H2025_A, question: "Thomas Jefferson is famous for many things. Name one.", answers: ["Writer of the Declaration of Independence", "Third president of the United States", "Doubled the size of the United States (Louisiana Purchase)", "First Secretary of State", "Founded the University of Virginia", "Writer of the Virginia Statute on Religious Freedom"], sixtyFiveTwenty: false },
  { n: 88, section: H2025_A, question: "James Madison is famous for many things. Name one.", answers: ["“Father of the Constitution”", "Fourth president of the United States", "President during the War of 1812", "One of the writers of the Federalist Papers"], sixtyFiveTwenty: false },
  { n: 89, section: H2025_A, question: "Alexander Hamilton is famous for many things. Name one.", answers: ["First Secretary of the Treasury", "One of the writers of the Federalist Papers", "Helped establish the First Bank of the United States", "Aide to General George Washington", "Member of the Continental Congress"], sixtyFiveTwenty: false },
  { n: 90, section: H2025_B, question: "What territory did the United States buy from France in 1803?", answers: ["Louisiana Territory", "Louisiana"], sixtyFiveTwenty: false },
  { n: 91, section: H2025_B, question: "Name one war fought by the United States in the 1800s.", answers: ["War of 1812", "Mexican-American War", "Civil War", "Spanish-American War"], sixtyFiveTwenty: false },
  { n: 92, section: H2025_B, question: "Name the U.S. war between the North and the South.", answers: ["The Civil War"], sixtyFiveTwenty: false },
  { n: 93, section: H2025_B, question: "The Civil War had many important events. Name one.", answers: ["(Battle of) Fort Sumter", "Emancipation Proclamation", "(Battle of) Vicksburg", "(Battle of) Gettysburg", "Sherman's March", "(Surrender at) Appomattox", "(Battle of) Antietam/Sharpsburg", "Lincoln was assassinated."], sixtyFiveTwenty: false },
  { n: 94, section: H2025_B, question: "Abraham Lincoln is famous for many things. Name one.", answers: ["Freed the slaves (Emancipation Proclamation)", "Saved (or preserved) the Union", "Led the United States during the Civil War", "16th president of the United States", "Delivered the Gettysburg Address"], sixtyFiveTwenty: true },
  { n: 95, section: H2025_B, question: "What did the Emancipation Proclamation do?", answers: ["Freed the slaves", "Freed slaves in the Confederacy", "Freed slaves in the Confederate states", "Freed slaves in most Southern states"], sixtyFiveTwenty: false },
  { n: 96, section: H2025_B, question: "What U.S. war ended slavery?", answers: ["The Civil War"], sixtyFiveTwenty: false },
  { n: 97, section: H2025_B, question: "What amendment says all persons born or naturalized in the United States, and subject to the jurisdiction thereof, are U.S. citizens?", answers: ["14th Amendment"], sixtyFiveTwenty: false },
  { n: 98, section: H2025_B, question: "When did all men get the right to vote?", answers: ["After the Civil War", "During Reconstruction", "(With the) 15th Amendment", "1870"], sixtyFiveTwenty: false },
  { n: 99, section: H2025_B, question: "Name one leader of the women's rights movement in the 1800s.", answers: ["Susan B. Anthony", "Elizabeth Cady Stanton", "Sojourner Truth", "Harriet Tubman", "Lucretia Mott", "Lucy Stone"], sixtyFiveTwenty: false },
  { n: 100, section: H2025_C, question: "Name one war fought by the United States in the 1900s.", answers: ["World War I", "World War II", "Korean War", "Vietnam War", "(Persian) Gulf War"], sixtyFiveTwenty: false },
  { n: 101, section: H2025_C, question: "Why did the United States enter World War I?", answers: ["Because Germany attacked U.S. (civilian) ships", "To support the Allied Powers (England, France, Italy, and Russia)", "To oppose the Central Powers (Germany, Austria-Hungary, the Ottoman Empire, and Bulgaria)"], sixtyFiveTwenty: false },
  { n: 102, section: H2025_C, question: "When did all women get the right to vote?", answers: ["1920", "After World War I", "(With the) 19th Amendment"], sixtyFiveTwenty: false },
  { n: 103, section: H2025_C, question: "What was the Great Depression?", answers: ["Longest economic recession in modern history"], sixtyFiveTwenty: false },
  { n: 104, section: H2025_C, question: "When did the Great Depression start?", answers: ["The Great Crash (1929)", "Stock market crash of 1929"], sixtyFiveTwenty: false },
  { n: 105, section: H2025_C, question: "Who was president during the Great Depression and World War II?", answers: ["(Franklin) Roosevelt"], sixtyFiveTwenty: false },
  { n: 106, section: H2025_C, question: "Why did the United States enter World War II?", answers: ["(Bombing of) Pearl Harbor", "Japanese attacked Pearl Harbor", "To support the Allied Powers (England, France, and Russia)", "To oppose the Axis Powers (Germany, Italy, and Japan)"], sixtyFiveTwenty: false },
  { n: 107, section: H2025_C, question: "Dwight Eisenhower is famous for many things. Name one.", answers: ["General during World War II", "President at the end of (during) the Korean War", "34th president of the United States", "Signed the Federal-Aid Highway Act of 1956 (Created the Interstate System)"], sixtyFiveTwenty: false },
  { n: 108, section: H2025_C, question: "Who was the United States' main rival during the Cold War?", answers: ["Soviet Union", "USSR", "Russia"], sixtyFiveTwenty: false },
  { n: 109, section: H2025_C, question: "During the Cold War, what was one main concern of the United States?", answers: ["Communism", "Nuclear war"], sixtyFiveTwenty: false },
  { n: 110, section: H2025_C, question: "Why did the United States enter the Korean War?", answers: ["To stop the spread of communism"], sixtyFiveTwenty: false },
  { n: 111, section: H2025_C, question: "Why did the United States enter the Vietnam War?", answers: ["To stop the spread of communism"], sixtyFiveTwenty: false },
  { n: 112, section: H2025_C, question: "What did the civil rights movement do?", answers: ["Fought to end racial discrimination"], sixtyFiveTwenty: false },
  { n: 113, section: H2025_C, question: "Martin Luther King, Jr. is famous for many things. Name one.", answers: ["Fought for civil rights", "Worked for equality for all Americans", "Worked to ensure that people would “not be judged by the color of their skin, but by the content of their character”"], sixtyFiveTwenty: true },
  { n: 114, section: H2025_C, question: "Why did the United States enter the Persian Gulf War?", answers: ["To force the Iraqi military from Kuwait"], sixtyFiveTwenty: false },
  { n: 115, section: H2025_C, question: "What major event happened on September 11, 2001 in the United States?", answers: ["Terrorists attacked the United States", "Terrorists took over two planes and crashed them into the World Trade Center in New York City", "Terrorists took over a plane and crashed into the Pentagon in Arlington, Virginia", "Terrorists took over a plane originally aimed at Washington, D.C., and crashed in a field in Pennsylvania"], sixtyFiveTwenty: true },
  { n: 116, section: H2025_C, question: "Name one U.S. military conflict after the September 11, 2001 attacks.", answers: ["(Global) War on Terror", "War in Afghanistan", "War in Iraq"], sixtyFiveTwenty: false },
  { n: 117, section: H2025_C, question: "Name one American Indian tribe in the United States.", answers: ["Apache", "Blackfeet", "Cayuga", "Cherokee", "Cheyenne", "Chippewa", "Choctaw", "Creek", "Crow", "Hopi", "Huron", "Inupiat", "Lakota", "Mohawk", "Mohegan", "Navajo", "Oneida", "Onondaga", "Pueblo", "Seminole", "Seneca", "Shawnee", "Sioux", "Teton", "Tuscarora"], sixtyFiveTwenty: false },
  { n: 118, section: H2025_C, question: "Name one example of an American innovation.", answers: ["Light bulb", "Automobile (cars, internal combustion engine)", "Skyscrapers", "Airplane", "Assembly line", "Landing on the moon", "Integrated circuit (IC)"], sixtyFiveTwenty: false },
  { n: 119, section: S2025_A, question: "What is the capital of the United States?", answers: ["Washington, D.C."], sixtyFiveTwenty: false },
  { n: 120, section: S2025_A, question: "Where is the Statue of Liberty?", answers: ["New York (Harbor)", "Liberty Island", "New Jersey (also acceptable)", "near New York City (also acceptable)", "on the Hudson (River) (also acceptable)"], sixtyFiveTwenty: false },
  { n: 121, section: S2025_A, question: "Why does the flag have 13 stripes?", answers: ["(Because there were) 13 original colonies", "(Because the stripes) represent the original colonies"], sixtyFiveTwenty: true },
  { n: 122, section: S2025_A, question: "Why does the flag have 50 stars?", answers: ["(Because there is) one star for each state", "(Because) each star represents a state", "(Because there are) 50 states"], sixtyFiveTwenty: false },
  { n: 123, section: S2025_A, question: "What is the name of the national anthem?", answers: ["The Star-Spangled Banner"], sixtyFiveTwenty: false },
  { n: 124, section: S2025_A, question: "The Nation's first motto was “E Pluribus Unum.” What does that mean?", answers: ["Out of many, one", "We all become one"], sixtyFiveTwenty: false },
  { n: 125, section: S2025_B, question: "What is Independence Day?", answers: ["A holiday to celebrate U.S. independence (from Britain)", "The country's birthday"], sixtyFiveTwenty: false },
  { n: 126, section: S2025_B, question: "Name three national U.S. holidays.", answers: ["New Year's Day", "Martin Luther King, Jr. Day", "Presidents Day (Washington's Birthday)", "Memorial Day", "Juneteenth", "Independence Day", "Labor Day", "Columbus Day", "Veterans Day", "Thanksgiving Day", "Christmas Day"], sixtyFiveTwenty: true },
  { n: 127, section: S2025_B, question: "What is Memorial Day?", answers: ["A holiday to honor soldiers who died in military service"], sixtyFiveTwenty: false },
  { n: 128, section: S2025_B, question: "What is Veterans Day?", answers: ["A holiday to honor people in the (U.S.) military", "A holiday to honor people who have served (in the U.S. military)"], sixtyFiveTwenty: false },
];

// ---------------------------------------------------------------------------
// Which test applies — USCIS rule (checked Dec 11, 2026, uscis.gov):
// the 2025 civics test applies to naturalization applications filed
// ON OR AFTER Oct 20, 2025; applications filed before that date take
// the 2008 test. The English test did not change.
// ---------------------------------------------------------------------------

export const CIVICS_TEST_CUTOFF = "2025-10-20";

export const CIVICS_PASS_RULES = {
  test2008: { bankSize: 100, asked: 10, pass: 6 },
  test2025: { bankSize: 128, asked: 20, pass: 12 },
  sixtyFiveTwenty: { bankSize: 20, asked: 10, pass: 6 },
} as const;

export const CIVICS_STUDY_URL =
  "https://www.uscis.gov/citizenship/find-study-materials-and-resources/study-for-the-test";

export const CIVICS_TEST_UPDATES_URL = "https://www.uscis.gov/citizenship/testupdates";

/** Which civics test an applicant takes, from the N-400 filing date
 *  (ISO date string, e.g. "2026-01-15"). null/unknown when no date is
 *  given — the UI must ask, never guess. */
export function whichCivicsTest(
  n400FiledOn: string | null | undefined,
): "2008" | "2025" | "unknown" {
  if (!n400FiledOn) return "unknown";
  const d = n400FiledOn.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return "unknown";
  return d < CIVICS_TEST_CUTOFF ? "2008" : "2025";
}

export const WHICH_TEST_EXPLAINER = {
  heading: "Which civics test will YOU take?",
  body:
    "USCIS is now using the 2025 civics test. It depends on the day USCIS received your Form N-400 — not the day of your interview. " +
    "Filed BEFORE October 20, 2025: you take the 2008 test — study the 100 questions; the officer asks up to 10 and you need 6 right. " +
    "Filed ON OR AFTER October 20, 2025: you take the 2025 test — study the 128 questions; the officer asks up to 20 and you need 12 right. " +
    "The officer stops asking once you reach the passing number or once passing is no longer possible. " +
    "If you are 65 or older and have been a permanent resident for 20 or more years, you study only the 20 questions marked with an asterisk in your test's list, and you may take the civics test in the language of your choice. " +
    "The English test did not change: speaking is judged from your N-400 interview answers, and you must read one of three sentences aloud and write one of three sentences correctly. " +
    "Some answers change with elections and appointments — answer with the official serving on the day of your interview, and check the USCIS Civics Test Updates page before you go.",
};

// ---------------------------------------------------------------------------
// English test vocabulary — USCIS's official reading and writing
// vocabulary lists (rev. 07/14). The test sentences are built by USCIS
// from these words only; USCIS does not publish the sentences.
// ---------------------------------------------------------------------------

export interface VocabularyGroup {
  group: string;
  words: string[];
}

export const READING_VOCABULARY: VocabularyGroup[] = [
  { group: "People", words: ["Abraham Lincoln", "George Washington"] },
  { group: "Civics", words: ["American flag", "Bill of Rights", "capital", "citizen", "city", "Congress", "country", "Father of Our Country", "government", "President", "right", "Senators", "state/states", "White House"] },
  { group: "Places", words: ["America", "United States", "U.S."] },
  { group: "Holidays", words: ["Presidents' Day", "Memorial Day", "Flag Day", "Independence Day", "Labor Day", "Columbus Day", "Thanksgiving"] },
  { group: "Question words", words: ["How", "What", "When", "Where", "Who", "Why"] },
  { group: "Verbs", words: ["can", "come", "do/does", "elects", "have/has", "is/are/was/be", "lives/lived", "meet", "name", "pay", "vote", "want"] },
  { group: "Other (function)", words: ["a", "for", "here", "in", "of", "on", "the", "to", "we"] },
  { group: "Other (content)", words: ["colors", "dollar bill", "first", "largest", "many", "most", "north", "one", "people", "second", "south"] },
];

export const WRITING_VOCABULARY: VocabularyGroup[] = [
  { group: "People", words: ["Adams", "Lincoln", "Washington"] },
  { group: "Civics", words: ["American Indians", "capital", "citizens", "Civil War", "Congress", "Father of Our Country", "flag", "free", "freedom of speech", "President", "right", "Senators", "state/states", "White House"] },
  { group: "Places", words: ["Alaska", "California", "Canada", "Delaware", "Mexico", "New York City", "United States", "Washington", "Washington, D.C."] },
  { group: "Months", words: ["February", "May", "June", "July", "September", "October", "November"] },
  { group: "Holidays", words: ["Presidents' Day", "Memorial Day", "Flag Day", "Independence Day", "Labor Day", "Columbus Day", "Thanksgiving"] },
  { group: "Verbs", words: ["can", "come", "elect", "have/has", "is/was/be", "lives/lived", "meets", "pay", "vote", "want"] },
  { group: "Other (function)", words: ["and", "during", "for", "here", "in", "of", "on", "the", "to", "we"] },
  { group: "Other (content)", words: ["blue", "dollar bill", "fifty/50", "first", "largest", "most", "north", "one", "one hundred/100", "people", "red", "second", "south", "taxes", "white"] },
];

/** Practice sentences built ONLY from the official vocabulary words
 *  above. Labelled practice — USCIS writes the real test sentences
 *  from the same vocabulary but does not publish them. */
export const ENGLISH_PRACTICE_SENTENCES: { sentence: string; kind: "reading" | "writing" }[] = [
  { sentence: "George Washington was the first President.", kind: "reading" },
  { sentence: "Abraham Lincoln was President during the Civil War.", kind: "reading" },
  { sentence: "The American flag has fifty stars.", kind: "reading" },
  { sentence: "Citizens can vote for the President.", kind: "reading" },
  { sentence: "Washington, D.C. is the capital of the United States.", kind: "writing" },
  { sentence: "People come to America to be free.", kind: "writing" },
  { sentence: "The White House is in Washington, D.C.", kind: "writing" },
  { sentence: "We pay taxes in the United States.", kind: "writing" },
];

export const ENGLISH_PRACTICE_LABEL =
  "Practice sentences we built from USCIS's official vocabulary words. USCIS writes the real test sentences from these same words but does not publish them — practise the words, not one fixed sentence.";
