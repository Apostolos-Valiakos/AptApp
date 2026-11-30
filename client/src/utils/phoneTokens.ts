// The phone design's colours (design B, docs/mobile/MOBILE_PLAN.md §3.1):
// always Pure's, for staff and clients. The CSS variables in
// assets/phone.css (--ph-*) must hold these same values; a unit test checks
// both that and that text stays readable on them.
export const PHONE_TOKENS = {
  dark: "#241c17",
  ink: "#2a211b",
  cream: "#f6f1ea",
  card: "#fffdf9",
  line: "#eadfd2",
  muted: "#8f7462",
  accent: "#b9906f",
  ok: "#467050",
  "ok-bg": "#e8f0e8",
  warn: "#935d1a",
  "warn-bg": "#f8eddc",
  bad: "#a8443a",
  "bad-bg": "#fbeceb",
} as const;

// WCAG contrast ratio between two #rrggbb colours (1 to 21).
const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrastRatio = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
