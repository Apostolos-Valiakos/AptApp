// The calendar's week and month views (Dec 2026): one person's bookings (a
// staff member, the sauna or hammam, or a room), or for everyone, a summary
// instead of every booking: in the week a grid of staff by day, in the month
// a line per day. Pure, for the composable (views/scheduler/useCalendarFocus.ts)
// and the tests.
import { toLocalDateStr } from "./staffAvailability";

/** The dropdown's "everyone". */
export const FOCUS_ALL = "all";
/** A room in the dropdown: "room:<id>" (staff are their own id). */
export const ROOM_FOCUS = "room:";

// Bookings that didn't happen don't count in the summaries.
const DID_NOT_HAPPEN = ["cancelled", "no-show", "no_show"];
const live = (appt: any) => !DID_NOT_HAPPEN.includes(String(appt?.status || "").toLowerCase());
const minutesOf = (svc: any) => Number(svc?.duration_minutes ?? svc?.duration_override ?? 60) || 0;

/** Whether one service line belongs to the chosen person or room. */
export const lineMatchesFocus = (svc: any, focus: string) => {
  if (!focus || focus === FOCUS_ALL) return true;
  if (focus.startsWith(ROOM_FOCUS)) return String(svc?.room_id || "") === focus.slice(ROOM_FOCUS.length);
  return String(svc?.staff_id || "") === focus;
};

export type SummaryCell = { date: string; bookings: number; minutes: number };
export type SummaryRow = { id: string; name: string; cells: SummaryCell[]; bookings: number; minutes: number };

/**
 * The week's grid: one row per staff member (in the order given), one cell per
 * day with their bookings that day (each booking once, however many of its
 * services are theirs) and the minutes of those services.
 */
export const weekSummary = (appointments: any[], staff: { id: string; title: string }[], days: string[]): SummaryRow[] => {
  const key = (staffId: string, day: string) => `${staffId}|${day}`;
  const bookings = new Map<string, Set<string>>();
  const minutes = new Map<string, number>();
  for (const appt of appointments || []) {
    if (!live(appt)) continue;
    for (const svc of appt.services || []) {
      if (!svc?.staff_id || !svc.start_time) continue;
      const k = key(String(svc.staff_id), toLocalDateStr(svc.start_time));
      if (!bookings.has(k)) bookings.set(k, new Set());
      bookings.get(k)!.add(String(appt.id));
      minutes.set(k, (minutes.get(k) || 0) + minutesOf(svc));
    }
  }
  return staff.map((s) => {
    const cells = days.map((date) => ({
      date,
      bookings: bookings.get(key(String(s.id), date))?.size || 0,
      minutes: minutes.get(key(String(s.id), date)) || 0,
    }));
    return {
      id: String(s.id),
      name: s.title,
      cells,
      bookings: cells.reduce((n, c) => n + c.bookings, 0),
      minutes: cells.reduce((n, c) => n + c.minutes, 0),
    };
  });
};

export type DaySummary = { date: string; bookings: number; staff: number };

/** The month's line per day: its bookings, and how many staff members have any. */
export const daySummaries = (appointments: any[], days: string[]): DaySummary[] => {
  const byDay = new Map<string, { bookings: Set<string>; staff: Set<string> }>();
  for (const appt of appointments || []) {
    if (!live(appt)) continue;
    for (const svc of appt.services || []) {
      if (!svc?.start_time) continue;
      const day = toLocalDateStr(svc.start_time);
      if (!byDay.has(day)) byDay.set(day, { bookings: new Set(), staff: new Set() });
      const entry = byDay.get(day)!;
      entry.bookings.add(String(appt.id));
      if (svc.staff_id) entry.staff.add(String(svc.staff_id));
    }
  }
  return days.map((date) => ({ date, bookings: byDay.get(date)?.bookings.size || 0, staff: byDay.get(date)?.staff.size || 0 }));
};

/** "6h 30′", "45′", "" for none. */
export const hoursLabel = (minutes: number) => {
  if (!minutes) return "";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h ? `${h}h${m ? ` ${m}′` : ""}` : `${m}′`;
};
