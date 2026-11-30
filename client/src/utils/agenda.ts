// The phone calendar's list view (docs/mobile/MOBILE_PLAN.md step 3): one
// day's bookings in time order, with the breaks, the free gaps within a
// therapist's working hours and a line at the time now. Pure, so the rules can
// be tested without the screen; SchedulerAgenda.vue draws the rows.

/** `free`: a cancelled or no-show booking, shown but not taking its time. */
export type AgendaItem = { id: string; start: Date; end: Date; free?: boolean };
export type AgendaRow<C, B> =
  | { kind: "card"; start: Date; end: Date; item: C }
  | { kind: "break"; start: Date; end: Date; item: B }
  | { kind: "gap"; start: Date; end: Date; minutes: number }
  | { kind: "now"; start: Date };

/** "HH:MM[:SS]" on the given day, as a Date in the device's time. */
export const atTime = (day: Date, hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  const d = new Date(day);
  d.setHours(h || 0, m || 0, 0, 0);
  return d;
};

const minutesBetween = (a: Date, b: Date) => Math.round((b.getTime() - a.getTime()) / 60000);

/**
 * Free time within `ranges` (a therapist's working hours that day) not taken
 * by any booking or break; only stretches of at least `minGap` minutes, since
 * shorter ones can't take a booking.
 */
export const freeGaps = (ranges: { start: Date; end: Date }[], busy: { start: Date; end: Date }[], minGap = 15) => {
  const taken = [...busy].sort((a, b) => a.start.getTime() - b.start.getTime());
  const gaps: { start: Date; end: Date; minutes: number }[] = [];
  for (const range of ranges) {
    let cursor = range.start;
    for (const b of taken) {
      if (b.end <= cursor || b.start >= range.end) continue;
      if (b.start > cursor) {
        const end = b.start < range.end ? b.start : range.end;
        if (minutesBetween(cursor, end) >= minGap) gaps.push({ start: cursor, end, minutes: minutesBetween(cursor, end) });
      }
      if (b.end > cursor) cursor = b.end;
    }
    if (range.end > cursor && minutesBetween(cursor, range.end) >= minGap) {
      gaps.push({ start: cursor, end: range.end, minutes: minutesBetween(cursor, range.end) });
    }
  }
  return gaps;
};

/**
 * The day's rows: bookings and breaks in time order; the free gaps when the
 * working hours are given (one therapist shown); and the line at `now` when
 * it falls on that day.
 */
export const buildAgenda = <C extends AgendaItem, B extends AgendaItem>(opts: {
  cards: C[];
  breaks?: B[];
  ranges?: { start: Date; end: Date }[] | null;
  now?: Date | null;
  day: Date;
  minGap?: number;
}): AgendaRow<C, B>[] => {
  const breaks = opts.breaks || [];
  const rows: AgendaRow<C, B>[] = [
    ...opts.cards.map((item) => ({ kind: "card" as const, start: item.start, end: item.end, item })),
    ...breaks.map((item) => ({ kind: "break" as const, start: item.start, end: item.end, item })),
  ];
  if (opts.ranges?.length) {
    const busy = [...opts.cards.filter((c) => !c.free), ...breaks];
    for (const g of freeGaps(opts.ranges, busy, opts.minGap)) rows.push({ kind: "gap", ...g });
  }
  // Same start: a booking before a break before a gap.
  const order = { card: 0, break: 1, gap: 2, now: 3 };
  rows.sort((a, b) => a.start.getTime() - b.start.getTime() || order[a.kind] - order[b.kind]);

  const now = opts.now;
  if (now && now.toDateString() === opts.day.toDateString()) {
    const i = rows.findIndex((r) => r.start > now);
    rows.splice(i === -1 ? rows.length : i, 0, { kind: "now", start: now });
  }
  return rows;
};
