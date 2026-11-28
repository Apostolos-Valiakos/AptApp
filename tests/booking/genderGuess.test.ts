// The name-based guess used to fill in the gender of clients from before it
// was required (scripts/gender_guess.js). A person checks the file it makes,
// so what matters is that sure guesses are right and doubtful ones say so.
import { describe, expect, test } from "vitest";
import { createRequire } from "node:module";

const { guessGender } = createRequire(import.meta.url)("../../scripts/gender_guess.js");

describe("guessGender", () => {
  test.each([
    ["Ελένη", "Παπαδοπούλου", "female"],
    ["Γιώργος", "Παπαδόπουλος", "male"],
    ["Σπύρος", "Τσιρίκογλου", "male"], // -ογλου doesn't vote
    ["Μαρία", "Γεωργίου", "female"],
    ["Ελισάβετ", "Οικονόμου", "female"], // ends like a man's name
    ["Maria", "Smith", "female"],
    ["Nikos", "Brown", "male"],
    ["ΚΩΝΣΤΑΝΤΙΝΙΔΟΥ ΣΟΦΙΑ", "", "female"], // surname typed in the first-name field
    ["Βασιλάκης", "Μανώλης", "male"],
  ])("%s %s → %s, sure", (first, last, gender) => {
    expect(guessGender(first, last)).toEqual({ gender, certainty: "sure" });
  });

  test("names pointing both ways: the stronger side, marked likely", () => {
    expect(guessGender("Μαρία", "Παπαδόπουλος")).toEqual({ gender: "male", certainty: "likely" });
  });

  test("a tie or nothing to go on: left for a person", () => {
    expect(guessGender("Νίκη", "Παπάς")).toEqual({ gender: null, certainty: "check" });
    expect(guessGender("", "Γεωργίου")).toEqual({ gender: null, certainty: "check" });
    expect(guessGender(null, null)).toEqual({ gender: null, certainty: "check" });
  });
});
