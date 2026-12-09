// The computer design's colours (docs/redesign/WEB_REDESIGN_PLAN.md §3.1,
// option B): one shop colour becomes a very dark header in its hue, B's
// neutral cream page, and an accent that is the shop's colour itself, made
// darker only when text on it or in it wouldn't read (WCAG 4.5:1). The same
// maths as the mock-up (docs/redesign/web-redesign-mockup.html) the owner
// chose from. Phones keep Pure's fixed colours (utils/phoneTokens.ts).
import { PHONE_TOKENS, contrastRatio } from "./phoneTokens";
import { DEFAULT_PRIMARY } from "../theme/appPreset";

type Rgb = [number, number, number];

const HEX = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;

const hexToRgb = (hex: string): Rgb => {
  let h = hex.replace("#", "");
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  const n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

const rgbToHex = (rgb: number[]) =>
  "#" + rgb.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("");

const rgbToHsl = ([r, g, b]: Rgb): Rgb => {
  r /= 255;
  g /= 255;
  b /= 255;
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  const l = (mx + mn) / 2;
  let h = 0;
  let s = 0;
  if (mx !== mn) {
    const d = mx - mn;
    s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
    h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h *= 60;
  }
  return [h, s * 100, l * 100];
};

const hsl = (h: number, s: number, l: number) => {
  s /= 100;
  l /= 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return rgbToHex([255 * f(0), 255 * f(8), 255 * f(4)]);
};

const alpha = (hex: string, a: number) => {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${a})`;
};

// The same hue, darker a step at a time, until it reads at 4.5:1 on every
// background given.
export const readableOn = (hex: string, backgrounds: string[]) => {
  let [h, s, l] = rgbToHsl(hexToRgb(hex));
  let out = hex.toLowerCase();
  while (backgrounds.some((bg) => contrastRatio(out, bg) < 4.5) && l > 2) {
    l -= 1;
    out = hsl(h, s, l);
  }
  return out;
};

export const isHexColour = (value: unknown): value is string => typeof value === "string" && HEX.test(value);

export function webTokens(shopColour: string) {
  const raw = isHexColour(shopColour) ? (shopColour.startsWith("#") ? shopColour : `#${shopColour}`) : DEFAULT_PRIMARY;
  const hex = rgbToHex(hexToRgb(raw));
  const [h, s0] = rgbToHsl(hexToRgb(hex));
  const s = Math.min(s0, 55);
  const hdr = hsl(h, s * 0.7, 11);
  const hdrInk = hsl(h, 30, 96);
  const bg = PHONE_TOKENS.cream;
  const card = PHONE_TOKENS.card;
  const acc = readableOn(hex, ["#ffffff", bg, card]);
  // On the dark header the accent (the selected item's mark) is the colour
  // made lighter instead, until it stands out at 3:1.
  let [ah, as, al] = rgbToHsl(hexToRgb(hex));
  let hdrAccent = hex;
  while (contrastRatio(hdrAccent, hdr) < 3 && al < 95) {
    al += 2;
    hdrAccent = hsl(ah, as, al);
  }
  return {
    shopColour: hex,
    hdr,
    hdrGlow: hsl(h, s * 0.8, 26),
    hdrInk,
    hdrInkDim: alpha(hdrInk, 0.62),
    hdrLine: alpha(hdrInk, 0.14),
    hdrAccent,
    bg,
    card,
    line: PHONE_TOKENS.line,
    lineSoft: "#f1e9df",
    ink: PHONE_TOKENS.ink,
    muted: PHONE_TOKENS.muted,
    seg: "#ece3d8",
    off: "#efe7dc",
    hover: "#faf5ee",
    acc,
    accSoft: alpha(acc, 0.1),
    accSoftLine: alpha(acc, 0.28),
    ok: PHONE_TOKENS.ok,
    okBg: PHONE_TOKENS["ok-bg"],
    warn: PHONE_TOKENS.warn,
    warnBg: PHONE_TOKENS["warn-bg"],
    bad: PHONE_TOKENS.bad,
    badBg: PHONE_TOKENS["bad-bg"],
    // True when the accent isn't the colour the shop chose (Settings says so).
    darkened: acc !== hex,
  };
}

export type WebTokens = ReturnType<typeof webTokens>;

// The tokens as CSS variables (--w-hdr, --w-hdr-glow, ...).
export const webTokenVars = (t: WebTokens) => {
  const vars: Record<string, string> = {};
  for (const [key, value] of Object.entries(t)) {
    if (typeof value !== "string" || key === "shopColour") continue;
    vars[`--w-${key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`] = value;
  }
  vars["--w-serif"] = '"Noto Serif Display", Georgia, serif';
  return vars;
};
