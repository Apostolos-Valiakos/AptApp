// The period chips on Αναλυτικά (docs/redesign/WEB_REDESIGN_PLAN.md step 6):
// each is a whole calendar period, as «Σήμερα» is the whole day. The week
// runs Monday to Sunday, as Greek calendars do.
export const PERIODS = ["today", "week", "month", "year"] as const;
export type Period = (typeof PERIODS)[number];

const day = (y: number, m: number, d: number) => new Date(y, m, d);

export const periodRange = (kind: Period, now = new Date()): { from: Date; to: Date } => {
  const y = now.getFullYear();
  const m = now.getMonth();
  const d = now.getDate();
  if (kind === "today") return { from: day(y, m, d), to: day(y, m, d) };
  if (kind === "week") {
    const sinceMonday = (now.getDay() + 6) % 7;
    return { from: day(y, m, d - sinceMonday), to: day(y, m, d - sinceMonday + 6) };
  }
  if (kind === "month") return { from: day(y, m, 1), to: day(y, m + 1, 0) };
  return { from: day(y, 0, 1), to: day(y, 11, 31) };
};

const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

// Which chip the chosen dates are, or null for any other dates (or none).
export const periodOf = (from: Date | null, to: Date | null, now = new Date()): Period | null => {
  if (!from || !to) return null;
  return PERIODS.find((p) => {
    const r = periodRange(p, now);
    return sameDay(r.from, new Date(from)) && sameDay(r.to, new Date(to));
  }) ?? null;
};
