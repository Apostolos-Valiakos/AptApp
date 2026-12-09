// WD0: the computer design's colours come from the shop's colour (option B,
// docs/redesign/WEB_REDESIGN_PLAN.md §3.1): a very dark header in its hue, B's
// cream page, and the shop's colour as the accent, darkened only when text
// wouldn't read on it or in it (4.5:1).
import { describe, expect, test } from "vitest";
import { webTokens, webTokenVars } from "../../client/src/utils/webTokens";
import { PHONE_TOKENS, contrastRatio } from "../../client/src/utils/phoneTokens";

const DARK = "#0f5ac2"; // the dev shop's blue
const MID = "#8b6f4e"; // Pure's brown
const LIGHT = "#f2d64b"; // a light yellow

describe("WD0 the computer palette", () => {
  test("the accent reads at 4.5:1 on white, the page and the cards, for dark, mid and light colours", () => {
    for (const colour of [DARK, MID, LIGHT, "#ffffff", "#d4a97a", "#7fd1c7"]) {
      const t = webTokens(colour);
      for (const bg of ["#ffffff", t.bg, t.card]) {
        expect(contrastRatio(t.acc, bg), `${colour} on ${bg}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  test("a colour that already reads is used as it is; a light one is darkened in the same hue", () => {
    expect(webTokens(DARK).acc).toBe(DARK);
    expect(webTokens(DARK).darkened).toBe(false);
    const light = webTokens(LIGHT);
    expect(light.darkened).toBe(true);
    expect(light.acc).not.toBe(LIGHT);
    // Same hue: the yellow stays yellow (red highest, blue lowest).
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(light.acc.slice(i, i + 2), 16));
    expect(r).toBeGreaterThan(b);
    expect(g).toBeGreaterThan(b);
  });

  test("the header is very dark in the shop's hue and its text reads at 7:1", () => {
    for (const colour of [DARK, MID, LIGHT]) {
      const t = webTokens(colour);
      expect(contrastRatio(t.hdrInk, t.hdr)).toBeGreaterThanOrEqual(7);
      expect(contrastRatio(t.hdrAccent, t.hdr)).toBeGreaterThanOrEqual(3);
    }
    // Blue in, a blue-dark header out.
    const [r, , b] = [1, 3, 5].map((i) => parseInt(webTokens(DARK).hdr.slice(i, i + 2), 16));
    expect(b).toBeGreaterThan(r);
  });

  test("the page, cards, lines, text and paid / waiting / owed colours are B's, whatever the shop's colour", () => {
    const t = webTokens(LIGHT);
    expect([t.bg, t.card, t.line, t.ink, t.muted]).toEqual([
      PHONE_TOKENS.cream,
      PHONE_TOKENS.card,
      PHONE_TOKENS.line,
      PHONE_TOKENS.ink,
      PHONE_TOKENS.muted,
    ]);
    expect([t.ok, t.warn, t.bad]).toEqual([PHONE_TOKENS.ok, PHONE_TOKENS.warn, PHONE_TOKENS.bad]);
  });

  test("no colour or a broken one falls back to Pure's brown", () => {
    expect(webTokens("").shopColour).toBe(MID);
    expect(webTokens("not a colour").acc).toBe(webTokens(MID).acc);
    expect(webTokens("#FFF").shopColour).toBe("#ffffff");
  });

  test("the CSS variables are named --w-*", () => {
    const vars = webTokenVars(webTokens(DARK));
    expect(vars["--w-hdr"]).toBe(webTokens(DARK).hdr);
    expect(vars["--w-hdr-glow"]).toBeDefined();
    expect(vars["--w-acc"]).toBe(DARK);
    expect(vars["--w-serif"]).toContain("Noto Serif Display");
    expect(vars["--w-darkened"]).toBeUndefined();
  });
});
