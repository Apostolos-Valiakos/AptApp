import { useAuthStore } from "./auth";
import { defineStore } from "pinia";
import { api } from "../api/http";
import { palette } from "@primeuix/themes";
import { PHONE_MAX_WIDTH } from "../composables/useIsPhone";
import { webTokenVars, webTokens } from "../utils/webTokens";

// The Android app (`vite --mode portal`) is always in Pure's colours, for
// every role (docs/mobile/ONE_APP_PLAN.md step 3): the shop's colour, set on
// the web, never covers them there.
export const keepsPureLook = () => import.meta.env.MODE === "portal";

// The computer design (docs/redesign/WEB_REDESIGN_PLAN.md §3): the shop's
// colour as --w-* variables, and PrimeVue's primary palette built from the
// readable accent rather than the raw colour. Only from the phone width up, so
// phones keep what they have (the raw colour on PrimeVue, Pure's own --ph-*).
// The palette is !important because the raw one is written on the root's own
// style, which a stylesheet can't otherwise cover.
// Each user picks the new design or «Κλασικό» on their profile (classic by
// default): the rules only apply while the page's root has WEB_DESIGN_CLASS,
// so a classic user sees exactly what they saw before.
export const WEB_TOKENS_STYLE_ID = "w-tokens";
export const WEB_DESIGN_CLASS = "w-design";

export const setWebDesign = (on: boolean) => document.documentElement.classList.toggle(WEB_DESIGN_CLASS, on);

export const webTokensCss = (colorHex: string) => {
  const tokens = webTokens(colorHex);
  const lines = Object.entries(webTokenVars(tokens)).map(([name, value]) => `${name}: ${value};`);
  lines.push(`--p-primary-color: ${tokens.acc} !important;`);
  for (const [key, value] of Object.entries(palette(tokens.acc) as Record<string, string>)) {
    lines.push(`--p-primary-${key}: ${value} !important;`);
  }
  return `@media (min-width: ${PHONE_MAX_WIDTH}px) {\n  :root.${WEB_DESIGN_CLASS} {\n    ${lines.join("\n    ")}\n  }\n}\n`;
};

const writeWebTokens = (colorHex: string) => {
  let style = document.getElementById(WEB_TOKENS_STYLE_ID);
  if (!style) {
    style = document.createElement("style");
    style.id = WEB_TOKENS_STYLE_ID;
    document.head.appendChild(style);
  }
  style.textContent = webTokensCss(colorHex);
};

// A client's portal on a computer has its own colours: nothing of the staff
// design may cover them.
const removeWebTokens = () => document.getElementById(WEB_TOKENS_STYLE_ID)?.remove();

export const useThemeStore = defineStore("theme", {
  state: () => ({
    primaryColor: "#8B6F4E", // Default — Pure Massage & Spa warm brown
  }),
  actions: {
    // 1. This updates the DOM immediately
    applyTheme(colorHex: string) {
      this.primaryColor = colorHex;
      if (keepsPureLook()) return;
      writeWebTokens(colorHex);

      // Generate the shades using PrimeVue's palette helper
      const shades = palette(colorHex);

      // Apply them to the HTML root
      const root = document.documentElement;

      // Set the main variable
      root.style.setProperty("--p-primary-color", colorHex);

      if (shades && typeof shades === "object") {
        Object.entries(shades).forEach(([key, value]) => {
          root.style.setProperty(`--p-primary-${key}`, value as string);
        });
      }
    },

    // 2. Fetch from DB
    async fetchAndApplyTheme() {
      try {
        // The client portal is always in Pure's colours (portal/theme): the
        // shop's colour, written on the page's root, would cover them.
        if (useAuthStore().isClient) return removeWebTokens();
        // Until the shop's colour arrives, before login and for the platform
        // owner (no shop), computers use Pure's brown and beige.
        if (!keepsPureLook()) writeWebTokens(this.primaryColor);
        if (!useAuthStore().token) return; // Not logged in: keep the default

        const data = await api.get("/api/v1/shop");
        if (data && data.primary_color) {
          this.applyTheme(data.primary_color);
        }
      } catch (error) {
        console.error("Failed to fetch theme:", error);
      }
    },
    async updateTheme(newColor: string) {
      // 1. Optimistic Update: Change the UI immediately so it feels fast
      const oldColor = this.primaryColor;
      this.applyTheme(newColor);

      try {
        await api.put("/api/v1/shop/theme", { primaryColor: newColor });

        // Success! (No action needed, UI is already updated)
      } catch (error) {
        console.error("Theme save failed:", error);
        this.applyTheme(oldColor);
      }
    },
  },
});
