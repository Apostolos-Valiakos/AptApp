// The phone login's greeting name and time of day (utils/rememberedLogin.ts).
import { describe, expect, test } from "vitest";
import { greetingKey, greetingName } from "../../client/src/utils/rememberedLogin";

describe("greetingName", () => {
  test.each([
    ["Μαρία Κωνσταντίνου", "Μαρία"],
    ["ΕΛΕΝΗ", "Ελενη"],
    ["ΝΙΚΟΣ", "Νικος"],
    ["  Anna  ", "Anna"],
    ["JOHN", "John"],
    ["", null],
    [null, null],
  ])("%s → %s", (input, expected) => {
    expect(greetingName(input as any)).toBe(expected);
  });
});

describe("greetingKey", () => {
  test.each([
    [0, "morning"],
    [11, "morning"],
    [12, "afternoon"],
    [17, "afternoon"],
    [18, "evening"],
    [23, "evening"],
  ])("%i:00 → %s", (hour, key) => {
    expect(greetingKey(hour)).toBe(key);
  });
});
