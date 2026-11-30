// The phone calendar's list view rules (utils/agenda.ts): time order, free
// gaps within working hours (15 minutes or more), the time-now line.
import { describe, expect, test } from "vitest";
import { atTime, buildAgenda, freeGaps } from "../../client/src/utils/agenda";

const DAY = new Date(2026, 11, 1);
const at = (hhmm: string) => atTime(DAY, hhmm);
const item = (id: string, from: string, to: string) => ({ id, start: at(from), end: at(to) });
const span = (rows: any[]) => rows.map((r) => `${r.kind}:${r.start.toTimeString().slice(0, 5)}${r.end ? "-" + r.end.toTimeString().slice(0, 5) : ""}`);

describe("freeGaps", () => {
  test("the working hours not taken by bookings or breaks", () => {
    const gaps = freeGaps([{ start: at("09:00"), end: at("17:00") }], [item("a", "09:00", "10:00"), item("b", "11:30", "12:30"), item("c", "16:00", "17:00")]);
    expect(gaps.map((g) => [g.start.toTimeString().slice(0, 5), g.end.toTimeString().slice(0, 5), g.minutes])).toEqual([
      ["10:00", "11:30", 90],
      ["12:30", "16:00", 210],
    ]);
  });

  test("shorter than 15 minutes isn't a gap; overlapping bookings count once", () => {
    const gaps = freeGaps([{ start: at("09:00"), end: at("11:00") }], [item("a", "09:00", "09:50"), item("b", "09:30", "10:00"), item("c", "10:10", "11:00")]);
    expect(gaps).toEqual([]);
  });

  test("a split shift: each part has its own gaps; bookings outside the hours don't make any", () => {
    const gaps = freeGaps(
      [{ start: at("09:00"), end: at("12:00") }, { start: at("16:00"), end: at("20:00") }],
      [item("a", "08:00", "09:30"), item("b", "16:00", "20:00")],
    );
    expect(gaps.map((g) => g.minutes)).toEqual([150]);
  });
});

describe("buildAgenda", () => {
  test("time order: bookings, breaks and gaps; the now line where it falls", () => {
    const rows = buildAgenda({
      day: DAY,
      cards: [item("b", "12:00", "13:00"), item("a", "09:00", "10:00")],
      breaks: [item("br", "13:00", "13:30")],
      ranges: [{ start: at("09:00"), end: at("15:00") }],
      now: at("11:12"),
    });
    expect(span(rows)).toEqual(["card:09:00-10:00", "gap:10:00-12:00", "now:11:12", "card:12:00-13:00", "break:13:00-13:30", "gap:13:30-15:00"]);
  });

  test("a cancelled booking is listed but its time is free", () => {
    const rows = buildAgenda({ day: DAY, cards: [{ ...item("x", "10:00", "11:00"), free: true }], ranges: [{ start: at("10:00"), end: at("11:00") }] });
    expect(span(rows)).toEqual(["card:10:00-11:00", "gap:10:00-11:00"]);
  });

  test("without working hours (everyone shown) there are no gaps; another day has no now line", () => {
    const rows = buildAgenda({ day: DAY, cards: [item("a", "09:00", "10:00"), item("b", "14:00", "15:00")], now: new Date(2026, 11, 2, 11, 0) });
    expect(span(rows)).toEqual(["card:09:00-10:00", "card:14:00-15:00"]);
  });

  test("now after the last booking goes last", () => {
    const rows = buildAgenda({ day: DAY, cards: [item("a", "09:00", "10:00")], now: at("19:00") });
    expect(rows.map((r) => r.kind)).toEqual(["card", "now"]);
  });
});
