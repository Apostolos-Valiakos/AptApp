// WD0: the computer design's colours are written for computers only. Phones
// keep the shop's raw colour on PrimeVue and Pure's own --ph-* colours, the
// client portal and the Android app get nothing of the staff design.
import { afterEach, describe, expect, test, vi } from "vitest";
import { palette } from "@primeuix/themes";
import { WEB_DESIGN_CLASS, WEB_TOKENS_STYLE_ID, setWebDesign, useThemeStore } from "../../client/src/stores/themes";
import { webTokens } from "../../client/src/utils/webTokens";
import { fakeServer, mountScreen, saveLogin } from "./helpers";
import { defineComponent, h } from "vue";

const css = () => document.getElementById(WEB_TOKENS_STYLE_ID)?.textContent ?? "";
const loggedInAs = async (role: string) => {
  saveLogin({ id: "u1", role, shop_id: "s1", ...(role === "client" ? { client_id: "c1" } : {}) });
  mountScreen(defineComponent({ render: () => h("div") }));
  const { useAuthStore } = await import("../../client/src/stores/auth");
  useAuthStore().user = { id: "u1", role, shop_id: "s1" } as any;
};

afterEach(() => {
  document.getElementById(WEB_TOKENS_STYLE_ID)?.remove();
  document.documentElement.style.removeProperty("--p-primary-color");
  vi.unstubAllEnvs();
});

describe("WD0 the shop's colour on computers", () => {
  test("a staff login writes the --w-* colours and a readable PrimeVue palette, from 768px wide only", async () => {
    await loggedInAs("frontdesk");
    fakeServer({ "GET /api/v1/shop": { body: { primary_color: "#f2d64b" } } });
    await useThemeStore().fetchAndApplyTheme();
    const t = webTokens("#f2d64b");
    expect(css()).toMatch(/^@media \(min-width: 768px\) \{\s*:root\.w-design \{/);
    expect(css()).toContain(`--w-hdr: ${t.hdr};`);
    expect(css()).toContain(`--w-acc: ${t.acc};`);
    expect(css()).toContain(`--p-primary-500: ${palette(t.acc)[500]} !important;`);
    // Phones: the root's own style keeps the colour as chosen, as before.
    expect(document.documentElement.style.getPropertyValue("--p-primary-color")).toBe("#f2d64b");
  });

  test("the colours apply only while the new design is on (classic by default)", async () => {
    expect(document.documentElement.classList.contains(WEB_DESIGN_CLASS)).toBe(false);
    setWebDesign(true);
    expect(document.documentElement.classList.contains(WEB_DESIGN_CLASS)).toBe(true);
    setWebDesign(false);
    expect(document.documentElement.classList.contains(WEB_DESIGN_CLASS)).toBe(false);
  });

  test("before the shop's colour arrives, and for the owner (no shop), computers use Pure's brown", async () => {
    await loggedInAs("owner");
    vi.spyOn(console, "error").mockImplementation(() => {});
    fakeServer({ "GET /api/v1/shop": { status: 403, body: {} } });
    useThemeStore().primaryColor = "#8B6F4E";
    await useThemeStore().fetchAndApplyTheme();
    expect(css()).toContain(`--w-hdr: ${webTokens("#8B6F4E").hdr};`);
  });

  test("a client's portal gets none of it, and a staff design left from before is removed", async () => {
    await loggedInAs("frontdesk");
    fakeServer({ "GET /api/v1/shop": { body: { primary_color: "#0f5ac2" } } });
    await useThemeStore().fetchAndApplyTheme();
    expect(css()).not.toBe("");
    await loggedInAs("client");
    await useThemeStore().fetchAndApplyTheme();
    expect(document.getElementById(WEB_TOKENS_STYLE_ID)).toBeNull();
  });

  test("the Android app keeps Pure's colours for staff too", async () => {
    vi.stubEnv("MODE", "portal");
    await loggedInAs("frontdesk");
    fakeServer({ "GET /api/v1/shop": { body: { primary_color: "#0f5ac2" } } });
    await useThemeStore().fetchAndApplyTheme();
    expect(document.getElementById(WEB_TOKENS_STYLE_ID)).toBeNull();
  });
});
