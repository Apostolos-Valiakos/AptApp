// The phone shell (design B, docs/mobile/MOBILE_PLAN.md step 2): the dark
// header with the page's title, the floating tab bar by role, and
// «Περισσότερα» with every other page the role can open (the computer's menu,
// minus the tabs). Computers keep the top bar. PH2.1–PH2.5.
import { beforeEach, describe, expect, test, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import { defineComponent, h } from "vue";
import { createRouter, createMemoryHistory } from "vue-router";
import realRouter from "../../client/src/router";
import Layout from "../../client/src/components/Layout.vue";
import PhoneTabBar from "../../client/src/components/phone/PhoneTabBar.vue";
import MoreView from "../../client/src/views/MoreView.vue";
import el from "../../client/src/i18n/locales/el";
import { fakeServer, mountScreen, saveLogin, settle } from "./helpers";

const Page = defineComponent({ render: () => h("div", { "data-testid": "page" }, "page") });
const appRouter = () =>
  createRouter({
    history: createMemoryHistory(),
    routes: [{ path: "/app/:rest(.*)*", component: Layout, children: [{ path: "", component: Page }] }, { path: "/:rest(.*)*", component: Page }],
  });
const login = (role: string) => {
  localStorage.clear();
  saveLogin({ id: "u1", role, shop_id: "s1", shop_name: "Pure Spa" });
  setActivePinia(createPinia());
  fakeServer();
};
const texts = (sel: string) => [...document.querySelectorAll(sel)].map((e) => e.textContent!.replace(/\s+/g, " ").trim());

beforeEach(() => vi.stubGlobal("innerWidth", 390));

describe("PH2.1 the tab bar by role", () => {
  test.each([
    ["staff", [el.nav.myDay, el.nav.profile]],
    ["frontdesk", [el.nav.calendar, el.nav.clients, el.nav.till, el.nav.more]],
    ["admin", [el.nav.calendar, el.nav.clients, el.nav.analytics, el.nav.more]],
    ["owner", [el.nav.platform, el.nav.demoRequests, el.nav.more]],
  ])("%s", async (role, tabs) => {
    login(role);
    mountScreen(PhoneTabBar);
    await settle();
    expect(texts('[data-testid="phone-tabs"] a')).toEqual(tabs);
  });
});

describe("PH2.2 «Περισσότερα» lists every other page the role can open", () => {
  test("front desk: the menu's pages minus the tabs, grouped; then the account", async () => {
    login("frontdesk");
    mountScreen(MoreView);
    await settle();
    const rows = texts('[data-testid="more-page"] a b');
    expect(rows).toEqual([
      el.nav.staff, el.nav.services, el.nav.products, // shop
      el.nav.giftCards, el.nav.membershipTiers, el.nav.packages, el.nav.qrScanner, // sales
      el.nav.expenses, // reports (the daily report is a tab)
      el.nav.profile,
    ]);
    expect(rows).not.toContain(el.nav.calendar);
    expect(rows).not.toContain(el.nav.clients);
  });

  test("admin: the analytics is a tab; no daily report, expenses or QR scanner (as the menu)", async () => {
    login("admin");
    mountScreen(MoreView);
    await settle();
    const rows = texts('[data-testid="more-page"] a b');
    for (const hidden of [el.nav.analytics, el.nav.dailyReport, el.nav.expenses, el.nav.qrScanner]) expect(rows).not.toContain(hidden);
    expect(rows).toContain(el.nav.packages);
  });
});

describe("PH2.3 the «Περισσότερα» page is for phones, and not for staff", () => {
  const landsOn = async (path: string) => {
    await realRouter.push(path);
    return realRouter.currentRoute.value.path;
  };
  test("a phone opens it; a computer goes to the calendar; staff go to their day", async () => {
    login("frontdesk");
    expect(await landsOn("/app/more")).toBe("/app/more");
    await realRouter.push("/signup");
    vi.stubGlobal("innerWidth", 1280);
    expect(await landsOn("/app/more")).toBe("/app/scheduler");
    await realRouter.push("/signup");
    vi.stubGlobal("innerWidth", 390);
    login("staff");
    expect(await landsOn("/app/more")).toBe("/app/scheduler");
  });
});

describe("PH2.4 the layout on a phone and on a computer", () => {
  test("390px: the dark header with the page's title and the tab bar, no top bar", async () => {
    login("frontdesk");
    const router = appRouter();
    await router.push("/app/clients");
    mountScreen(defineComponent({ render: () => h(Layout) }), { router });
    await settle();
    expect(document.querySelector('[data-testid="phone-header-title"]')!.textContent).toBe(el.nav.clients);
    expect(document.querySelector('[data-testid="phone-header-eyebrow"]')!.textContent).toBe("Pure Spa");
    expect(document.querySelector('[data-testid="phone-tab-clients"]')!.classList.contains("on")).toBe(true);
    expect(document.querySelector("nav.sticky")).toBeNull();
    expect(document.querySelector('[data-testid="page"]')).not.toBeNull();
  });

  test("a page opened from «Περισσότερα» keeps that tab lit", async () => {
    login("frontdesk");
    const router = appRouter();
    await router.push("/app/gift-cards");
    mountScreen(defineComponent({ render: () => h(Layout) }), { router });
    await settle();
    expect(document.querySelector('[data-testid="phone-tab-more"]')!.classList.contains("on")).toBe(true);
    expect(document.querySelector('[data-testid="phone-header-title"]')!.textContent).toBe(el.nav.giftCards);
  });

  test("a page outside the menu (the bonus) names itself and keeps the analytics tab lit", async () => {
    login("admin");
    const meta = realRouter.getRoutes().find((r) => r.path === "/app/bonus-report")!.meta;
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: "/app", component: Layout, children: [{ path: "bonus-report", component: Page, meta }] }],
    });
    await router.push("/app/bonus-report");
    mountScreen(defineComponent({ render: () => h(Layout) }), { router });
    await settle();
    expect(document.querySelector('[data-testid="phone-header-title"]')!.textContent).toBe(el.bonus.title);
    expect(document.querySelector('[data-testid="phone-tab-money"]')!.classList.contains("on")).toBe(true);
  });

  test("1024px: the top bar as before, no phone header or tab bar", async () => {
    vi.stubGlobal("innerWidth", 1024);
    login("frontdesk");
    const router = appRouter();
    await router.push("/app/clients");
    mountScreen(defineComponent({ render: () => h(Layout) }), { router });
    await settle();
    expect(document.querySelector('[data-testid="phone-header"]')).toBeNull();
    expect(document.querySelector('[data-testid="phone-tabs"]')).toBeNull();
    expect(document.querySelector("nav.sticky")).not.toBeNull();
  });
});

describe("PH2.5 language and signing out from «Περισσότερα»", () => {
  test("EN switches the language", async () => {
    login("frontdesk");
    mountScreen(MoreView);
    await settle();
    document.querySelector<HTMLElement>('[data-testid="more-lang-en"]')!.click();
    await settle();
    expect(localStorage.getItem("locale")).toBe("en");
    const { i18n } = await import("../../client/src/i18n");
    i18n.global.locale.value = "el";
  });
});

describe("PH9.1 the profile page on a phone", () => {
  test("a therapist (no «Περισσότερα» tab) can change the language and sign out there", async () => {
    login("staff");
    fakeServer({ "GET /api/v1/profile": { body: { user_id: "u1", username: "maria", role: "staff" } } });
    const ProfileView = (await import("../../client/src/views/profileView.vue")).default;
    mountScreen(ProfileView);
    await settle();
    expect(document.querySelector('[data-testid="profile-account-logout"]')).not.toBeNull();
    expect(document.querySelector('[data-testid="profile-account-lang-en"]')).not.toBeNull();
  });

  test("a computer has neither (its top bar does)", async () => {
    vi.stubGlobal("innerWidth", 1024);
    login("staff");
    fakeServer({ "GET /api/v1/profile": { body: { user_id: "u1", username: "maria", role: "staff" } } });
    const ProfileView = (await import("../../client/src/views/profileView.vue")).default;
    mountScreen(ProfileView);
    await settle();
    expect(document.querySelector('[data-testid="profile-account-logout"]')).toBeNull();
  });
});
