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

// WD4 and on: «Κλασική» stays as it is because every redesign rule (the
// compact booking dialog's included) applies only under `.w-design`.
describe("WD4 the redesign's styles are for the new design only", () => {
  test("every selector in web.css starts at .w-design", () => {
    const css = read("assets/web.css").replace(/\/\*[\s\S]*?\*\//g, "");
    const selectors = [...css.matchAll(/([^{};]+)\{/g)]
      .map((m) => m[1].trim())
      .filter((s) => !s.startsWith("@"))
      .flatMap((s) => s.split(",").map((p) => p.trim()));
    expect(selectors.length).toBeGreaterThan(20);
    expect(selectors.filter((s) => !/^(:root)?\.w-design\b/.test(s) && !/^(from|to|\d+%)$/.test(s))).toEqual([]);
  });

  test("the booking dialog's compact spacing: the service cards and the gaps between sections", () => {
    const css = read("assets/web.css");
    expect(css).toMatch(/\.w-design \.w-booking \[data-w="svc-card"\] \{\s*padding: 14px 16px;/);
    expect(css).toMatch(/\.w-design \.w-booking \[data-w="main-tab"\] > :not\(\[hidden\]\) ~ :not\(\[hidden\]\) \{\s*margin-top: 14px;/);
  });
});
