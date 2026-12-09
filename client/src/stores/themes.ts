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

// The phone's own choice (WEB_REDESIGN_PLAN.md step 9b): while the page's root
// has PHONE_CLASSIC_CLASS, a phone shows the classic look (the computer pages
// shrunk down, as before the phone design) and phone.css stays off. Only for
// signed-in staff in the browser: the login, clients' portal and the Android
// app always keep the phone design.
export const PHONE_CLASSIC_CLASS = "ph-classic";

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

export type UiDesign = "classic" | "new";
export type NavLayout = "top" | "side";
const asDesign = (value: unknown): UiDesign => (value === "new" ? "new" : "classic");
const asNavLayout = (value: unknown): NavLayout => (value === "side" ? "side" : "top");

export const useThemeStore = defineStore("theme", {
  state: () => ({
    primaryColor: "#8B6F4E", // Default — Pure Massage & Spa warm brown
    // This user's choice (WEB_REDESIGN_PLAN.md step 1): classic until they
    // switch on their profile.
    design: "classic" as UiDesign,
    // Where the shop's menu sits, for both designs (the admin's choice).
    navLayout: "top" as NavLayout,
  }),
  getters: {
    // The phone's choice, kept on the account (the new phone design until
    // switched).
    phoneDesign: (): UiDesign => (useAuthStore().user?.ui_phone_design === "classic" ? "classic" : "new"),
    // Whether a phone shows the classic look for this person.
    phoneClassic(): boolean {
      const auth = useAuthStore();
      return this.phoneDesign === "classic" && !keepsPureLook() && auth.isAuthenticated && !auth.isClient;
    },
  },
  actions: {
    // The phone's switch on the profile: shown at once, put back if the server
    // refuses (the caller tells the user). Kept in the saved login, so the
    // next start (or offline) opens in it.
    setPhoneDesign(design: UiDesign) {
      const auth = useAuthStore();
      if (!auth.user || auth.user.ui_phone_design === design) return;
      auth.user = { ...auth.user, ui_phone_design: design };
      localStorage.setItem("user", JSON.stringify(auth.user));
    },
    async savePhoneDesign(design: UiDesign) {
      const before = this.phoneDesign;
      this.setPhoneDesign(design);
      try {
        await api.put("/api/v1/profile/design", { phone_design: design });
      } catch (error) {
        this.setPhoneDesign(before);
        throw error;
      }
    },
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

    // The new design or the classic one, at once. The Android app keeps its
    // own look whatever the choice, and so does a client's portal. The choice
    // is copied into the saved login, so the next start (or offline) opens in
    // it before the server answers.
    applyDesign(design: UiDesign) {
      this.design = design;
      const auth = useAuthStore();
      setWebDesign(design === "new" && !keepsPureLook() && !auth.isClient);
      if (auth.user && auth.user.ui_design !== design) {
        auth.user = { ...auth.user, ui_design: design };
        localStorage.setItem("user", JSON.stringify(auth.user));
      }
    },

    // 2. Fetch from DB
    async fetchAndApplyTheme() {
      const auth = useAuthStore();
      // The client portal is always in Pure's colours (portal/theme): the
      // shop's colour, written on the page's root, would cover them.
      if (auth.isClient) {
        setWebDesign(false);
        return removeWebTokens();
      }
      // Until the shop's colour arrives, before login and for the platform
      // owner (no shop), computers use Pure's brown and beige.
      if (!keepsPureLook()) writeWebTokens(this.primaryColor);
      this.applyDesign(asDesign(auth.user?.ui_design));
      if (!auth.token) return; // Not logged in: keep the default

      // The design is the user's own (the owner has one too, but no shop).
      const design = api
        .get("/api/v1/profile/design")
        .then((d: any) => {
          this.applyDesign(asDesign(d?.design));
          if (d?.phone_design) this.setPhoneDesign(asDesign(d.phone_design));
        })
        .catch((error) => console.error("Failed to fetch the design:", error));
      try {
        const data = await api.get("/api/v1/shop");
        if (data && data.primary_color) {
          this.applyTheme(data.primary_color);
        }
        if (data) this.navLayout = asNavLayout(data.nav_layout);
      } catch (error) {
        console.error("Failed to fetch theme:", error);
      }
      await design;
    },

    // The user's switch on their profile: shown at once, put back if the
    // server refuses (the caller tells the user).
    async saveDesign(design: UiDesign) {
      const before = this.design;
      this.applyDesign(design);
      try {
        await api.put("/api/v1/profile/design", { design });
      } catch (error) {
        this.applyDesign(before);
        throw error;
      }
    },

    // The admin's top / side choice for the whole shop.
    async saveNavLayout(layout: NavLayout) {
      const before = this.navLayout;
      this.navLayout = layout;
      try {
        await api.put("/api/v1/shop/theme", { navLayout: layout });
      } catch (error) {
        this.navLayout = before;
        throw error;
      }
    },
    // The settings page's save: shown at once, put back and thrown if the
    // server refuses (the page says which card failed).
    async saveTheme(colour: string) {
      const before = this.primaryColor;
      this.applyTheme(colour);
      try {
        await api.put("/api/v1/shop/theme", { primaryColor: colour });
      } catch (error) {
        this.applyTheme(before);
        throw error;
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
