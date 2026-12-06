// The calendar's week and month views (client/src/utils/calendarFocus.ts):
// whose bookings a line is, and the summaries for everyone.
import { describe, expect, it } from "vitest";
import { FOCUS_ALL, daySummaries, hoursLabel, lineMatchesFocus, weekSummary } from "../../client/src/utils/calendarFocus";

const line = (staff_id: string, start: string, minutes = 60, room_id: string | null = null) => ({ staff_id, start_time: start, duration_minutes: minutes, room_id });
const appt = (id: string, status: string, ...services: any[]) => ({ id, status, services });

describe("whose line it is", () => {
  it("a staff member's, a room's, or anyone's for everyone", () => {
    const l = line("anna", "2026-11-02T10:00:00", 60, "r1");
    expect(lineMatchesFocus(l, "anna")).toBe(true);
    expect(lineMatchesFocus(l, "maria")).toBe(false);
    expect(lineMatchesFocus(l, "room:r1")).toBe(true);
    expect(lineMatchesFocus(l, "room:r2")).toBe(false);
    expect(lineMatchesFocus(l, FOCUS_ALL)).toBe(true);
  });
});

describe("the week's grid", () => {
  const staff = [{ id: "anna", title: "ΑΝΝΑ" }, { id: "maria", title: "ΜΑΡΙΑ" }];
  const days = ["2026-11-02", "2026-11-03"];

  it("each booking once per staff member and day, with their minutes; cancelled and no-shows left out", () => {
    const rows = weekSummary(
      [
        // Two of Anna's services on one booking: one booking, 90 minutes.
        appt("a1", "confirmed", line("anna", "2026-11-02T10:00:00", 60), line("anna", "2026-11-02T11:00:00", 30)),
        appt("a2", "completed", line("anna", "2026-11-02T15:00:00", 60), line("maria", "2026-11-02T15:00:00", 45)),
        appt("a3", "cancelled", line("maria", "2026-11-03T10:00:00", 60)),
        appt("a4", "no-show", line("maria", "2026-11-03T12:00:00", 60)),
        appt("a5", "confirmed", line("maria", "2026-11-03T17:00:00", 60)),
      ],
      staff,
      days,
    );
    expect(rows.map((r) => [r.id, r.cells.map((c) => [c.bookings, c.minutes]), r.bookings, r.minutes])).toEqual([
      ["anna", [[2, 150], [0, 0]], 2, 150],
      ["maria", [[1, 45], [1, 60]], 2, 105],
    ]);
  });

  it("a staff member with nothing still has their row", () => {
    expect(weekSummary([], staff, days).map((r) => r.bookings)).toEqual([0, 0]);
  });
});

describe("the month's line per day", () => {
  it("bookings and therapists with any, live ones only", () => {
    const summaries = daySummaries(
      [
        appt("a1", "confirmed", line("anna", "2026-11-02T10:00:00"), line("maria", "2026-11-02T10:00:00")),
        appt("a2", "confirmed", line("anna", "2026-11-02T12:00:00")),
        appt("a3", "cancelled", line("eleni", "2026-11-02T14:00:00")),
      ],
      ["2026-11-02", "2026-11-03"],
    );
    expect(summaries).toEqual([
      { date: "2026-11-02", bookings: 2, staff: 2 },
      { date: "2026-11-03", bookings: 0, staff: 0 },
    ]);
  });

  it("hours as 6h 30′", () => {
    expect([hoursLabel(390), hoursLabel(45), hoursLabel(120), hoursLabel(0)]).toEqual(["6h 30′", "45′", "2h", ""]);
  });
});
