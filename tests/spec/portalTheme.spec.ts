// The portal's own look: its preset (always Pure's bronze) while the portal is
// open, the staff app's preset back once it closes, and the client's light /
// dark choice. PT1–PT3.
import { afterEach, describe, expect, test, vi } from "vitest";
import { defineComponent, h, nextTick } from "vue";
import { Theme, palette } from "@primeuix/themes";
import { usePortalTheme, DARK_CLASS } from "../../client/src/portal/composables/usePortalTheme";
import { appPreset } from "../../client/src/theme/appPreset";
import { useThemeStore } from "../../client/src/stores/themes";
import { fakeServer, mountScreen, saveLogin, settle } from "./helpers";

const Host = defineComponent({ setup: () => (usePortalTheme(), () => h("div")) });
const primary500 = () => (Theme.getPreset() as any)?.semantic?.primary?.[500];
const darkMedia = (matches: boolean) => {
  const listeners: (() => void)[] = [];
  const media = { matches, addEventListener: (_: string, f: () => void) => listeners.push(f), removeEventListener: () => {} };
  vi.stubGlobal("matchMedia", () => media);
  return { flip: (to: boolean) => ((media.matches = to), listeners.forEach((f) => f())) };
};
const open = () => {
  saveLogin({ id: "u1", role: "client", shop_id: "s1", client_id: "c1" });
  fakeServer();
  return mountScreen(Host);
};

afterEach(() => {
  document.documentElement.classList.remove(DARK_CLASS);
});

describe("PT1 always Pure's bronze", () => {
  // Changed on the owner's request (Nov 2026): the portal no longer takes the
  // shop's colour; it stays in the prototype's bronze, lighter in the dark.
  test("the portal's primary is the bronze whatever the shop's colour, and stays so when it changes", async () => {
    darkMedia(false);
    useThemeStore().primaryColor = "#2E6B5E";
    open();
    await settle();
    expect(primary500()).toBe(palette("#8B6F4E")[500]);
    expect((Theme.getPreset() as any).semantic.colorScheme.light.surface[50]).toBe("#faf7f2");
    expect((Theme.getPreset() as any).semantic.colorScheme.dark.primary.color).toBe("#c49a6c");
    useThemeStore().primaryColor = "#7A3B69";
    await nextTick();
    expect(primary500()).toBe(palette("#8B6F4E")[500]);
  });

  test("leaving the portal puts the staff app's theme back", async () => {
    darkMedia(false);
    const wrapper = open();
    await settle();
    wrapper.unmount();
    expect(Theme.getPreset()).toEqual(appPreset);
  });
});

describe("PT2 always light", () => {
  // Changed (Nov 2026, design B, docs/mobile/MOBILE_PLAN.md step 11): the
  // portal is always light (its header is dark); the client's light / dark
  // choice and following the device are gone.
  test("light even when the device is dark", async () => {
    darkMedia(true);
    open();
    await settle();
    expect(document.documentElement.classList.contains(DARK_CLASS)).toBe(false);
  });
});

describe("PT3 the staff app stays light", () => {
  test("closing the portal removes dark mode", async () => {
    darkMedia(true);
    const wrapper = open();
    await settle();
    wrapper.unmount();
    expect(document.documentElement.classList.contains(DARK_CLASS)).toBe(false);
  });
});

describe("PT4 text that reads on the shop's colour", () => {
  test("white on a dark colour, near-black on a light one (WCAG contrast)", async () => {
    const { textOn } = await import("../../client/src/portal/theme/portalPreset");
    expect(textOn("#8B6F4E")).toBe("#ffffff");
    expect(textOn("#2E6B5E")).toBe("#ffffff");
    expect(textOn("#D4A97A")).toBe("#211a14");
    expect(textOn("#F2E8DC")).toBe("#211a14");
    expect(textOn("not a colour")).toBe("#ffffff");
  });
});

describe("PT5 the shop's colour stays out of the portal", () => {
  // Found in the step M browser check (Nov 2026): on the web, the staff app's
  // theme store wrote the shop's colour (blue in the dev data) on the page's
  // root, which covered the portal's bronze.
  test("a client login doesn't write the shop's colour on the page; a staff login still does", async () => {
    document.documentElement.style.removeProperty("--p-primary-color");
    saveLogin({ id: "u1", role: "client", shop_id: "s1", client_id: "c1" });
    fakeServer({ "GET /api/v1/shop": { body: { primary_color: "#0f5ac2" } } });
    await useThemeStore().fetchAndApplyTheme();
    expect(document.documentElement.style.getPropertyValue("--p-primary-color")).toBe("");

    saveLogin({ id: "u2", role: "frontdesk", shop_id: "s1" });
    const { useAuthStore } = await import("../../client/src/stores/auth");
    useAuthStore().user = { id: "u2", role: "frontdesk", shop_id: "s1" } as any;
    await useThemeStore().fetchAndApplyTheme();
    expect(document.documentElement.style.getPropertyValue("--p-primary-color")).toBe("#0f5ac2");
    document.documentElement.style.removeProperty("--p-primary-color");
  });
});

// docs/mobile/ONE_APP_PLAN.md step 3: the Android app is one app for clients
// and staff, always in Pure's colours.
describe("PT6 in the Android app staff keep Pure's colours too", () => {
  test("a staff login in the app doesn't write the shop's colour; the choice is still kept for Settings", async () => {
    vi.stubEnv("MODE", "portal");
    try {
      document.documentElement.style.removeProperty("--p-primary-color");
      saveLogin({ id: "u2", role: "frontdesk", shop_id: "s1" });
      fakeServer({ "GET /api/v1/shop": { body: { primary_color: "#0f5ac2" } } });
      const { useAuthStore } = await import("../../client/src/stores/auth");
      useAuthStore().user = { id: "u2", role: "frontdesk", shop_id: "s1" } as any;
      const theme = useThemeStore();
      await theme.fetchAndApplyTheme();
      expect(document.documentElement.style.getPropertyValue("--p-primary-color")).toBe("");
      expect(theme.primaryColor).toBe("#0f5ac2");
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
