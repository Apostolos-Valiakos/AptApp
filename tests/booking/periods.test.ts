// WD6 (docs/redesign/WEB_REDESIGN_PLAN.md step 6): the period chips on
// Αναλυτικά cover whole calendar periods (the week Monday to Sunday), and the
// charts take the shop's colour as the buttons do.
import { describe, expect, test } from "vitest";
import { periodOf, periodRange } from "../../client/src/utils/periods";
import { CHART_COMPANIONS, chartColours } from "../../client/src/utils/chartColours";
import { webTokens } from "../../client/src/utils/webTokens";

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const range = (r: { from: Date; to: Date }) => [ymd(r.from), ymd(r.to)];
const WEDNESDAY = new Date(2026, 11, 9, 15, 30);

describe("WD6 the period chips", () => {
  test("today, the week from Monday to Sunday, the month, the year", () => {
    expect(range(periodRange("today", WEDNESDAY))).toEqual(["2026-12-09", "2026-12-09"]);
    expect(range(periodRange("week", WEDNESDAY))).toEqual(["2026-12-07", "2026-12-13"]);
    expect(range(periodRange("month", WEDNESDAY))).toEqual(["2026-12-01", "2026-12-31"]);
    expect(range(periodRange("year", WEDNESDAY))).toEqual(["2026-01-01", "2026-12-31"]);
  });

  test("a Sunday belongs to the week that started the Monday before", () => {
    expect(range(periodRange("week", new Date(2026, 11, 13)))).toEqual(["2026-12-07", "2026-12-13"]);
    expect(range(periodRange("week", new Date(2026, 11, 14)))).toEqual(["2026-12-14", "2026-12-20"]);
  });

  test("February and a week across two months", () => {
    expect(range(periodRange("month", new Date(2028, 1, 10)))).toEqual(["2028-02-01", "2028-02-29"]);
    expect(range(periodRange("week", new Date(2026, 11, 31)))).toEqual(["2026-12-28", "2027-01-03"]);
  });

  test("which chip the chosen dates are; other dates (or none) are no chip", () => {
    expect(periodOf(new Date(2026, 11, 1), new Date(2026, 11, 31), WEDNESDAY)).toBe("month");
    expect(periodOf(new Date(2026, 11, 9), new Date(2026, 11, 9), WEDNESDAY)).toBe("today");
    expect(periodOf(new Date(2026, 11, 2), new Date(2026, 11, 31), WEDNESDAY)).toBeNull();
    expect(periodOf(null, null, WEDNESDAY)).toBeNull();
  });
});

describe("WD6 the chart colours", () => {
  test("the shop's colour as the buttons have it, then the muted companions", () => {
    const c = chartColours("#0f5ac2");
    expect(c.acc).toBe(webTokens("#0f5ac2").acc);
    expect(c.series).toEqual([c.acc, ...CHART_COMPANIONS]);
  });

  test("a light shop colour is darkened for the charts as for the buttons", () => {
    expect(chartColours("#f5d76e").acc).toBe(webTokens("#f5d76e").acc);
    expect(chartColours("#f5d76e").acc).not.toBe("#f5d76e");
  });
});
