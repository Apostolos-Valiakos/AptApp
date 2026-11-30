// PH0: the phone design's colours are Pure's fixed ones, the same in the CSS
// and in code, and text on them stays readable (WCAG AA for text, more for the
// cream on the dark header).
import { describe, expect, test } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { PHONE_TOKENS, contrastRatio } from "../../client/src/utils/phoneTokens";

const css = fs.readFileSync(path.join(__dirname, "../../client/src/assets/phone.css"), "utf8");

describe("PH0 the phone palette", () => {
  test("phone.css holds the same values as utils/phoneTokens.ts", () => {
    for (const [name, value] of Object.entries(PHONE_TOKENS)) {
      expect(css, `--ph-${name}`).toMatch(new RegExp(`--ph-${name}:\\s*${value};`, "i"));
    }
  });

  test("text is readable on the page, the cards and the header", () => {
    const t = PHONE_TOKENS;
    for (const bg of [t.cream, t.card]) {
      expect(contrastRatio(t.ink, bg)).toBeGreaterThanOrEqual(7);
      expect(contrastRatio(t.muted, bg)).toBeGreaterThanOrEqual(3.5);
    }
    expect(contrastRatio(t.cream, t.dark)).toBeGreaterThanOrEqual(7);
    for (const [fg, bg] of [[t.ok, t["ok-bg"]], [t.warn, t["warn-bg"]], [t.bad, t["bad-bg"]]]) {
      expect(contrastRatio(fg, bg)).toBeGreaterThanOrEqual(4.5);
    }
  });

  test("the contrast formula: black on white is 21, a colour on itself is 1", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrastRatio("#8f7462", "#8f7462")).toBe(1);
  });
});
