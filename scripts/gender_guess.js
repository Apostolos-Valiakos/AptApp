// Guesses a client's gender from their name, for filling in the clients from
// before gender was required (scripts/guess_genders.js). Greek names mostly
// say it in their ending; both name fields are read, since many clients have
// their surname typed into the first-name field.
//
// Each word votes: a name on the exception lists counts 3 (an ending that
// misleads: ΕΛΙΣΑΒΕΤ, ΒΙΚΥ...); a surname ending only one gender uses counts 2
// (-ΟΠΟΥΛΟΥ / -ΙΔΟΥ female, -ΟΠΟΥΛΟΣ / -ΙΔΗΣ male); any other ending counts 1
// (-ΟΣ -ΑΣ -ΗΣ -ΕΣ male; -Α -Η -Ω -Υ female). Surnames in -ΟΥ that both use
// (Γεωργίου, Οικονόμου, Τσιρίκογλου) don't vote.
//
// The answer: { gender: "female" | "male" | null, certainty: "sure" | "likely"
// | "check" }. "sure": votes one way only; "likely": votes both ways, one side
// ahead; "check": a tie or nothing to go on (a person decides).

const plain = (text) =>
  String(text || "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "") // accents (combining marks)
    .toLocaleUpperCase("el")
    .replace(/[^A-ZΑ-Ω\s-]/g, " ");

// Names whose ending says the wrong thing (or nothing).
const FEMALE_NAMES = new Set([
  "ΕΛΙΣΑΒΕΤ", "ΕΛΠΙΣ", "ΧΑΡΙΣ", "ΙΡΙΣ", "ΔΩΡΙΣ", "ΡΟΥΘ", "ΕΣΤΕΡ", "ΚΑΡΜΕΝ", "ΒΙΒΙΑΝ", "ΣΙΣΣΥ", "ΚΑΡΟΛΙΝ", "ΜΑΡΙΟΝ",
  "ELIZABETH", "MARIA", "ELENI", "ANNA", "SOFIA", "KATERINA", "CHRISTINA", "GEORGIA", "IOANNA", "DIMITRA", "VASILIKI",
  "EVA", "OLGA", "NATALIA", "IRENE", "IRINI", "ELENA", "VICKY", "NANCY", "KELLY", "MARY", "HELEN", "KATIA", "LINA",
  "ANNE", "JULIA", "EMMA", "SARAH", "LAURA", "ANGELA", "DESPINA", "STELLA", "ZOE",
]);
const MALE_NAMES = new Set([
  "ΣΙΜΕΩΝ", "ΣΥΜΕΩΝ", "ΑΛΕΞ", "ΤΟΜ", "ΕΡΙΚ", "ΤΖΕΦ", "ΜΑΡΚ", "ΤΖΟΝ", "ΣΤΙΒ", "ΠΑΟΛΟ", "ΜΑΡΙΟ", "ΚΑΡΛΟ",
  "GEORGE", "GIORGOS", "NIKOS", "DIMITRIS", "JOHN", "GIANNIS", "KOSTAS", "CHRISTOS", "ALEX", "PETER", "MICHAEL",
  "MIKE", "DAVID", "PAUL", "MARK", "NICK", "ANDREAS", "THOMAS", "TOM", "JAMES", "ROBERT", "PAOLO", "MARIO",
]);
const FEMALE_SURNAME = ["ΟΠΟΥΛΟΥ", "ΙΔΟΥ", "ΑΔΟΥ"];
const MALE_SURNAME = ["ΟΠΟΥΛΟΣ", "ΙΔΗΣ", "ΑΔΗΣ", "ΑΚΗΣ"];

const ends = (word, list) => list.some((e) => word.endsWith(e));

/** One word's vote: [gender, weight], or null. */
const voteOf = (word) => {
  if (word.length < 3) return null;
  if (FEMALE_NAMES.has(word)) return ["female", 3];
  if (MALE_NAMES.has(word)) return ["male", 3];
  if (ends(word, FEMALE_SURNAME)) return ["female", 2];
  if (ends(word, MALE_SURNAME)) return ["male", 2];
  if (word.endsWith("ΟΥ")) return null; // Γεωργίου, Οικονόμου, Τσιρίκογλου: both
  if (ends(word, ["ΟΣ", "ΑΣ", "ΗΣ", "ΕΣ"])) return ["male", 1];
  if (ends(word, ["Α", "Η", "Ω", "Υ"])) return ["female", 1];
  // Latin letters.
  if (ends(word, ["OS", "AS", "IS"])) return ["male", 1];
  if (ends(word, ["A"])) return ["female", 1];
  return null;
};

/** The guess for a client named `firstName` `lastName` (either may hold the other). */
const guessGender = (firstName, lastName) => {
  const score = { female: 0, male: 0 };
  const words = plain(`${firstName || ""} ${lastName || ""}`).split(/[\s-]+/).filter(Boolean);
  for (const w of words) {
    const vote = voteOf(w);
    if (vote) score[vote[0]] += vote[1];
  }
  if (score.female === score.male) return { gender: null, certainty: "check" };
  const [lead, other] = score.female > score.male ? ["female", "male"] : ["male", "female"];
  // Nothing pointing the other way: sure. Votes both ways, one side ahead: likely.
  const certainty = score[other] === 0 ? "sure" : "likely";
  return { gender: lead, certainty };
};

module.exports = { guessGender, plain };
