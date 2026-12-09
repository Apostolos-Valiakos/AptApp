// WD3 (docs/redesign/WEB_REDESIGN_PLAN.md step 3): the computer redesign
// changes only the frame around the calendar. The grid's three line weights,
// the square cards and their markings are pinned here, and no redesign style
// may reach into FullCalendar's grid.
import { describe, expect, test } from "vitest";
import fs from "node:fs";
import path from "node:path";

const read = (file: string) => fs.readFileSync(path.join(__dirname, "../../client/src", file), "utf8").replace(/\r/g, "");
const calendar = read("views/scheduler/scheduler.css");
const rule = (selector: string) => {
  const at = calendar.indexOf(`\n${selector} {`);
  expect(at, selector).toBeGreaterThanOrEqual(0);
  return calendar.slice(at, calendar.indexOf("}", at));
};

describe("WD3 the calendar's grid and cards stay as they are", () => {
  test("three line weights: quarter hours faint, the half hour bold, the hour bolder", () => {
    expect(rule(".fc-timegrid-slot")).toContain("border-top: 1px solid #f8fafc !important;");
    expect(rule(".fc-slot-half-hour")).toContain("border-top: 1px solid #e7e8eb !important;");
    expect(rule(".fc-slot-half-hour-bold")).toContain("border-top: 2px solid #dde3e9 !important;");
    expect(rule(".fc-slot-hour")).toContain("border-top: 2px solid #cbd5e1 !important;");
  });

  test("square cards with their completed, unpaid and cancelled edges", () => {
    expect(rule(".fc-v-event")).toContain("border-radius: 0;");
    expect(rule(".fc-event.fc-completed")).toContain("border-left: 3px solid #2563eb !important;");
    expect(rule(".fc-event.fc-completed.fc-completed-unpaid")).toContain("border-left: 3px solid #f97316 !important;");
    expect(rule(".fc-event.fc-did-not-happen")).toContain("border-left: 3px solid #dc2626 !important;");
  });

  test("overtime stripes and the working hours' line", () => {
    expect(rule(".fc-overtime-part")).toContain("repeating-linear-gradient(135deg, rgba(15, 23, 42, 0.17) 0 4px, transparent 4px 9px)");
    expect(rule(".fc-hours-line")).toContain("border-top: 2px solid #0f172a;");
  });

  test("the redesign's styles never touch FullCalendar", () => {
    expect(read("assets/web.css")).not.toMatch(/\.fc[-\s.]/);
  });
});
