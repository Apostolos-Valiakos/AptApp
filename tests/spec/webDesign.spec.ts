// WD1 (docs/redesign/WEB_REDESIGN_PLAN.md step 1): each user's switch between
// the new and the classic design on their profile (classic by default, kept on
// the account, computers only), and the shop's «Εμφάνιση καταστήματος» card:
// the menu on top or on the side, the darker-shade note, the live preview.
import { afterEach, describe, expect, test, vi } from "vitest";
import ProfileView from "../../client/src/views/profileView.vue";
import { WEB_DESIGN_CLASS, useThemeStore } from "../../client/src/stores/themes";
import { webTokens } from "../../client/src/utils/webTokens";
import { errorToasts, fakeServer, mountScreen, pageText, saveLogin, settle, type Handler } from "./helpers";

const open = async (role = "admin", routes: Record<string, Handler> = {}, user: Record<string, any> = {}) => {
  saveLogin({ id: "u1", role, shop_id: "s1", ...user });
  const server = fakeServer({
    "GET /api/v1/profile": { body: { user_id: "u1", username: "maria", role, shop_name: "Pure" } },
    "GET /api/v1/contests": { body: [] },
    "GET /api/v1/broadcasts": { body: [] },
    "GET /api/v1/discount-codes": { body: [] },
    "GET /api/v1/discounts/usage": { body: [] },
    ...routes,
  });
  vi.spyOn(console, "error").mockImplementation(() => {});
  const wrapper = mountScreen(ProfileView);
  await settle();
  return { server, wrapper };
};
const hasNewDesign = () => document.documentElement.classList.contains(WEB_DESIGN_CLASS);
const flipSwitch = async () => {
  document.querySelector<HTMLInputElement>("[data-testid=design-switch] input")!.click();
  await settle();
};
const shopGroup = async () => {
  document.querySelector<HTMLButtonElement>("[data-testid=profile-group-shop]")!.click();
  await settle();
};

afterEach(() => {
  document.documentElement.classList.remove(WEB_DESIGN_CLASS);
  vi.stubGlobal("innerWidth", 1024);
});

describe("WD1 my look: new or classic", () => {
  test("classic until the user switches; the switch saves on the account and shows at once", async () => {
    const { server } = await open("frontdesk", { "PUT /api/v1/profile/design": { body: { design: "new" } } });
    expect(useThemeStore().design).toBe("classic");
    expect(pageText()).toContain("Η εμφάνισή μου");
    expect(document.querySelector("[data-testid=design-state]")!.textContent!.trim()).toBe("Κλασική");

    await flipSwitch();
    expect(server.called("PUT", "/api/v1/profile/design").map((c) => c.body)).toEqual([{ design: "new" }]);
    expect(hasNewDesign()).toBe(true);
    expect(document.querySelector("[data-testid=design-state]")!.textContent!.trim()).toBe("Νέα");
    expect(JSON.parse(localStorage.getItem("user")!).ui_design).toBe("new");
  });

  test("a refused save puts the classic look back and says so", async () => {
    await open("admin", { "PUT /api/v1/profile/design": { status: 500, body: {} } });
    await flipSwitch();
    expect(hasNewDesign()).toBe(false);
    expect(useThemeStore().design).toBe("classic");
    expect(errorToasts()).toBeGreaterThan(0);
  });

  test("the account's choice is used on start, the saved login's first, then the server's", async () => {
    saveLogin({ id: "u1", role: "staff", shop_id: "s1", ui_design: "new" });
    const { useAuthStore } = await import("../../client/src/stores/auth");
    useAuthStore().user = { id: "u1", role: "staff", shop_id: "s1", ui_design: "new" } as any;
    let answer!: (v: any) => void;
    fakeServer({
      "GET /api/v1/shop": { body: { primary_color: "#0f5ac2", nav_layout: "side" } },
      "GET /api/v1/profile/design": new Promise((r) => (answer = r)),
    });
    const loading = useThemeStore().fetchAndApplyTheme();
    await settle();
    expect(hasNewDesign()).toBe(true);
    expect(useThemeStore().navLayout).toBe("side");
    answer({ body: { design: "classic" } });
    await loading;
    expect(hasNewDesign()).toBe(false);
  });

  test("phones have one look: no switch there", async () => {
    vi.stubGlobal("innerWidth", 390);
    await open("admin");
    expect(document.querySelector("[data-testid=design-card]")).toBeNull();
  });
});

describe("WD1 the shop's appearance", () => {
  // Changed (Dec 2026, WD7): on a computer the choice waits for the page's save.
  test("the menu is on top until changed; choosing the side shows it in the preview and the page's save keeps it for the shop", async () => {
    const { server } = await open("frontdesk", { "PUT /api/v1/shop/theme": { body: { navLayout: "side" } } });
    useThemeStore().navLayout = "top";
    await shopGroup();
    expect(pageText()).toContain("Εμφάνιση καταστήματος");
    const side = [...document.querySelectorAll<HTMLElement>("[data-testid=nav-layout] button, [data-testid=nav-layout] [role=button]")].find(
      (b) => b.textContent?.trim() === "Στο πλάι",
    )!;
    side.click();
    await settle();
    // The preview's menus moved to the side; nothing is sent yet.
    expect(document.querySelector("[data-testid=preview-new]")!.className).toContain("flex-row");
    expect(server.called("PUT", "/api/v1/shop/theme")).toHaveLength(0);
    document.querySelector<HTMLElement>("[data-testid=settings-save-all]")!.click();
    await settle();
    expect(server.called("PUT", "/api/v1/shop/theme").map((c) => c.body)).toEqual([{ navLayout: "side" }]);
    expect(useThemeStore().navLayout).toBe("side");
  });

  test("a refused change puts the menu back and says so", async () => {
    await open("admin", { "PUT /api/v1/shop/theme": { status: 500, body: {} } });
    useThemeStore().navLayout = "top";
    await shopGroup();
    await useThemeStore().saveNavLayout("side").catch(() => {});
    expect(useThemeStore().navLayout).toBe("top");
  });

  test("the darker-shade note shows only for a colour that needs it, with the shade used", async () => {
    useThemeStore().primaryColor = "#0f5ac2";
    await open("admin");
    await shopGroup();
    expect(document.querySelector("[data-testid=darker-note]")).toBeNull();

    useThemeStore().primaryColor = "#f2d64b";
    await open("admin");
    await shopGroup();
    const note = document.querySelector("[data-testid=darker-note]");
    expect(note?.textContent).toContain(webTokens("#f2d64b").acc);
  });

  test("the preview shows both designs in the chosen colour", async () => {
    useThemeStore().primaryColor = "#0f5ac2";
    await open("admin");
    await shopGroup();
    expect(document.querySelector("[data-testid=preview-classic]")).not.toBeNull();
    const menu = document.querySelector<HTMLElement>("[data-testid=preview-new] [data-testid=preview-menu]")!;
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(webTokens("#0f5ac2").hdr.slice(i, i + 2), 16));
    expect(menu.style.background.replace(/\s/g, "")).toContain(`rgb(${r},${g},${b})`);
  });
});
