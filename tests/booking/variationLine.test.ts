// The line under a past visit's services that says which variation was picked
// (utils/serviceVariations.ts variationLine).
import { describe, expect, test } from "vitest";
import { variationLine } from "../../client/src/utils/serviceVariations";

describe("variationLine", () => {
  test("one service: just its variation", () => {
    expect(variationLine([{ name: "LASER FULL BODY", variation: "2Η ΣΥΝΕΔΡΙΑ" }])).toBe("2Η ΣΥΝΕΔΡΙΑ");
  });
  test("several services: each variation with its service, those without one left out", () => {
    expect(
      variationLine([
        { name: "Holistic Therapy", variation: "1 ώρα" },
        { name: "Σάουνα", variation: null },
        { name: "LASER ", variation: " 3Η ΣΥΝΕΔΡΙΑ " },
      ]),
    ).toBe("Holistic Therapy: 1 ώρα · LASER: 3Η ΣΥΝΕΔΡΙΑ");
  });
  test("no variations, blank ones or no services: nothing", () => {
    expect(variationLine([{ name: "Massage", variation: null }, { name: "Sauna", variation: "  " }])).toBe("");
    expect(variationLine([])).toBe("");
    expect(variationLine(undefined)).toBe("");
  });
});
