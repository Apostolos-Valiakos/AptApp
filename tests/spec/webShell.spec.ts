// WD2 (docs/redesign/WEB_REDESIGN_PLAN.md step 2): the computer's frame. The
// shop puts its menu on top (the default) or on the side, in both designs;
// the side menu collapses to icons (remembered per user on that computer,
// collapsed by default below 1280px), names its pages in a dark label on
// hover, and keeps the user, the bell, the language and signing out at its
// bottom. Phones keep their own shell whatever the setting.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import { defineComponent, h } from "vue";
import { createRouter, createMemoryHistory } from "vue-router";
import Layout from "../../client/src/components/Layout.vue";
import el from "../../client/src/i18n/locales/el";
import { WEB_DESIGN_CLASS, useThemeStore } from "../../client/src/stores/themes";
import { fakeServer, mountScreen, saveLogin, settle } from "./helpers";

const Page = defineComponent({ render: () => h("div", { "data-testid": "page" }, "page") });
const mounted: { unmount: () => void }[] = [];
const unmountAll = () => {
  while (mounted.length) mounted.pop()!.unmount();
  document.body.innerHTML = "";
};
const login = (role: string, user: Record<string, any> = {}) => {
  unmountAll();
  localStorage.clear();
  saveLogin({ id: `u-${role}`, role, shop_id: "s1", shop_name: "Pure Spa", ...user });
  setActivePinia(createPinia());
  fakeServer();
};
const open = async (opts: { layout?: "top" | "side"; design?: "new" | "classic"; path?: string } = {}) => {
  const theme = useThemeStore();
  theme.navLayout = opts.layout ?? "top";
  theme.applyDesign(opts.design ?? "classic");
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: "/:rest(.*)*", component: Page }],
  });
  await router.push(opts.path ?? "/app/clients");
  const wrapper = mountScreen(defineComponent({ render: () => h(Layout) }), { router });
  mounted.push(wrapper);
  await settle();
  return { router, wrapper };
};
const $ = (sel: string) => document.querySelector<HTMLElement>(sel);
const texts = (sel: string) => [...document.querySelectorAll(sel)].map((e) => e.textContent!.replace(/\s+/g, " ").trim());
const shell = () => $("[data-testid=app-shell]")!;
const sideLinks = () => texts("[data-testid=side-menu] .sm-link");
const topLinks = () => texts("[data-testid=top-bar] [data-testid=nav-links] a");

beforeEach(() => vi.stubGlobal("innerWidth", 1440));
afterEach(() => {
  document.documentElement.classList.remove(WEB_DESIGN_CLASS);
  unmountAll();
});

describe("WD2 top or side, per the shop's setting, in both designs", () => {
  test("a shop that never chose has today's top bar, in the classic design exactly as before", async () => {
    login("admin");
    await open();
    expect(shell().dataset.shell).toBe("top");
    expect($("[data-testid=top-bar]")!.className).toContain("bg-gradient-to-r");
    expect($("[data-testid=side-menu]")).toBeNull();
    expect(shell().className).toContain("bg-[var(--p-primary-100)]");
  });

  test("the side: classic in today's colours, new in the dark shade, on a cream sheet", async () => {
    login("admin");
    await open({ layout: "side" });
    expect(shell().dataset.shell).toBe("side");
    expect($("[data-testid=top-bar]")).toBeNull();
    expect($("[data-testid=side-menu]")!.className).toContain("sm-classic");
    expect($("[data-testid=page-area]")!.className).not.toContain("w-sheet");

    login("admin");
    await open({ layout: "side", design: "new" });
    expect($("[data-testid=side-menu]")!.className).toContain("sm-new");
    expect(shell().className).toContain("w-frame");
    expect($("[data-testid=page-area]")!.className).toContain("w-sheet-side");
  });

  test("the new design on top: B's dark bar, the open page lit in the shop's colour", async () => {
    login("admin");
    await open({ design: "new" });
    expect($("[data-testid=top-bar]")!.className).toContain("w-topbar");
    expect($("[data-testid=top-bar] a[href='/app/clients']")!.className).toContain("w-topbar-on");
    expect($("[data-testid=page-area]")!.className).toContain("w-sheet-top");
  });

  // The same pages; the side menu lists them by group, so a page can move up
  // into its group (front desk: «Πακέτα Επισκέψεων» joins «Πωλήσεις»).
  test.each(["staff", "frontdesk", "admin", "super_admin", "owner"])("%s sees the same pages on the side as on top", async (role) => {
    login(role);
    await open();
    const top = topLinks();
    login(role);
    await open({ layout: "side" });
    expect([...sideLinks()].sort()).toEqual([...top].sort());
    expect(sideLinks().length).toBeGreaterThan(0);
  });

  test("the side menu's pages are grouped under titles, as «Περισσότερα»", async () => {
    login("frontdesk");
    await open({ layout: "side" });
    expect(texts("[data-testid=side-menu] .sm-group-title")).toEqual([
      el.nav.groups.shop,
      el.nav.groups.sales,
      el.nav.groups.reports,
    ]);
  });

  test("phones keep their own shell whatever the shop's setting and the user's design", async () => {
    vi.stubGlobal("innerWidth", 390);
    login("admin");
    await open({ layout: "side", design: "new" });
    expect(shell().dataset.shell).toBe("phone");
    expect($("[data-testid=side-menu]")).toBeNull();
    expect(shell().className).not.toContain("w-frame");
  });
});

describe("WD2 collapsing the side menu", () => {
  test("open from 1280px, collapsed below, until the user chooses", async () => {
    login("admin");
    await open({ layout: "side" });
    expect($("[data-testid=side-menu]")!.dataset.collapsed).toBe("false");

    vi.stubGlobal("innerWidth", 1024);
    login("admin");
    await open({ layout: "side" });
    expect($("[data-testid=side-menu]")!.dataset.collapsed).toBe("true");
  });

  test("the user's choice is kept on that computer at every width, for that user only", async () => {
    login("admin");
    await open({ layout: "side" });
    $("[data-testid=side-menu-toggle]")!.click();
    await settle();
    expect($("[data-testid=side-menu]")!.dataset.collapsed).toBe("true");
    const saved = { ...localStorage };

    // The same user, another day, on a wide screen: still collapsed.
    unmountAll();
    setActivePinia(createPinia());
    await open({ layout: "side" });
    expect($("[data-testid=side-menu]")!.dataset.collapsed).toBe("true");

    // Another user on the same computer starts from the width's default.
    login("frontdesk");
    for (const [k, v] of Object.entries(saved)) if (k.startsWith("pure.sideMenu")) localStorage.setItem(k, v as string);
    await open({ layout: "side" });
    expect($("[data-testid=side-menu]")!.dataset.collapsed).toBe("false");
  });

  test("collapsed: icons only, the page's name in a dark label on hover, lines instead of titles", async () => {
    vi.stubGlobal("innerWidth", 1024);
    login("admin");
    await open({ layout: "side", design: "new" });
    expect(texts("[data-testid=side-menu] .sm-group-title")).toEqual([]);
    expect(document.querySelectorAll("[data-testid=side-menu] .sm-sep").length).toBeGreaterThan(0);
    const link = $("[data-testid='side-menu-link-/app/clients']")!;
    link.dispatchEvent(new MouseEvent("mouseenter"));
    await settle();
    const label = $("[data-testid=side-menu-label]")!;
    expect(label.textContent!.trim()).toBe(el.nav.clients);
    expect(label.className).toContain("sm-label-new");
    link.dispatchEvent(new MouseEvent("mouseleave"));
    await settle();
    expect($("[data-testid=side-menu-label]")).toBeNull();
  });
});

describe("WD2 the bottom of the side menu", () => {
  test("open: avatar, name and role, then the bell, the language and signing out", async () => {
    login("frontdesk", { display_name: "Μαρία Παπά" });
    await open({ layout: "side" });
    expect($("[data-testid=side-menu-name]")!.textContent).toBe("Μαρία Παπά");
    expect($("[data-testid=side-menu-role]")!.textContent).toBe(el.nav.roles.frontdesk);
    expect($("[data-testid=side-menu-foot] .sm-avatar")!.textContent).toBe("ΜΠ");
    expect($("[data-testid=side-menu-foot] [data-testid=staff-bell]")).not.toBeNull();
    expect($("[data-testid=side-menu-language]")).not.toBeNull();
    expect($("[data-testid=side-menu-foot] [data-testid=logout]")).not.toBeNull();
  });

  test("collapsed: the avatar and the bell only", async () => {
    vi.stubGlobal("innerWidth", 1024);
    login("frontdesk");
    await open({ layout: "side" });
    expect($("[data-testid=side-menu-foot] .sm-avatar")).not.toBeNull();
    expect($("[data-testid=side-menu-foot] [data-testid=staff-bell]")).not.toBeNull();
    expect($("[data-testid=side-menu-language]")).toBeNull();
    expect($("[data-testid=side-menu-foot] [data-testid=logout]")).toBeNull();
  });

  test("the language switches and signing out still works from there", async () => {
    login("admin");
    const { router } = await open({ layout: "side" });
    $("[data-testid=side-menu-language]")!.click();
    await settle();
    expect(texts("[data-testid=side-menu] .sm-link")).toContain("Clients");
    $("[data-testid=side-menu-foot] [data-testid=logout]")!.click();
    await vi.waitFor(() => expect(localStorage.getItem("token")).toBeNull());
    await vi.waitFor(() => expect(router.currentRoute.value.path).toBe("/"));
  });

  test("the brand: Pure's wordmark for Pure, another shop's name in the new design", async () => {
    login("admin");
    await open({ layout: "side", design: "new" });
    expect($("[data-testid=side-menu-brand] .sm-word")).not.toBeNull();
    login("admin", { shop_name: "Αύρα Spa" });
    await open({ layout: "side", design: "new" });
    expect($("[data-testid=side-menu-brand]")!.textContent!.trim()).toBe("Αύρα Spa");
  });
});

describe("WD2 the banners beside the side menu", () => {
  test("impersonation's strip is at the top of the page area, right of the menu", async () => {
    login("admin");
    localStorage.setItem("originalToken", "token-owner");
    localStorage.setItem("originalUser", JSON.stringify({ id: "o1", role: "owner" }));
    setActivePinia(createPinia());
    await open({ layout: "side" });
    const strip = [...document.querySelectorAll<HTMLElement>("[data-testid=page-area] > div")].find((d) =>
      d.textContent?.includes(el.platform.banner.exit),
    );
    expect(strip).toBeDefined();
    expect(strip!.className).toContain("top-0");
  });
});
