// Phones (design B, docs/mobile/MOBILE_PLAN.md step 4): how many calendar
// columns fit across the screen, 3 to 8, chosen with a pinch (or − / + in the
// ⋮ menu) and kept on the device; swiping sideways shows the rest. Shared by
// the calendar's options (each column's width) and the phone controls.
import { ref } from "vue";

export const MIN_COLUMNS = 3;
export const MAX_COLUMNS = 8;
const KEY = "scheduler.phoneColumns";
// The time axis on the left of the grid.
const AXIS_WIDTH = 44;

const clamp = (n: number) => Math.min(MAX_COLUMNS, Math.max(MIN_COLUMNS, Math.round(n)));
const read = () => {
  try {
    const n = Number(localStorage.getItem(KEY));
    return n ? clamp(n) : MIN_COLUMNS;
  } catch {
    return MIN_COLUMNS;
  }
};

export const phoneColumns = ref(read());
export const setPhoneColumns = (n: number) => {
  phoneColumns.value = clamp(n);
  try {
    localStorage.setItem(KEY, String(phoneColumns.value));
  } catch {}
};

/** Each column's width for a screen this wide. */
export const phoneColumnWidth = (screenWidth: number, columns = phoneColumns.value) =>
  Math.max(30, Math.floor((screenWidth - AXIS_WIDTH) / columns));

/**
 * A two-finger gesture's result: spreading the fingers sideways shows fewer,
 * wider columns; pinching them in shows more. A mostly up-and-down gesture
 * isn't for the columns (it's the rows' zoom): null.
 */
export const pinchColumns = (
  from: { dx: number; dy: number },
  to: { dx: number; dy: number },
  columns = phoneColumns.value,
): number | null => {
  const changeX = Math.abs(to.dx) - Math.abs(from.dx);
  const changeY = Math.abs(to.dy) - Math.abs(from.dy);
  if (Math.abs(changeX) < 30 || Math.abs(changeX) < Math.abs(changeY)) return null;
  const ratio = Math.abs(to.dx) / Math.max(1, Math.abs(from.dx));
  return clamp(columns / ratio);
};

// Each column's round on a phone: one of the palette's warm colours, the same
// for a person every time.
const AVATAR_COLOURS = ["#7a9a7e", "#b9906f", "#c4875f", "#8e6f9c", "#6d8fa8", "#5f8a8b", "#a7766b", "#8a8a5c"];
export const phoneColumnColor = (id: string) => {
  let h = 0;
  for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return AVATAR_COLOURS[h % AVATAR_COLOURS.length];
};
