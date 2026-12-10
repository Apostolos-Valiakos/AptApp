// The phone tab bar's + (design B), raised in its middle as the portal's
// Book: it opens the page's own "new" form (a client on Clients, a product
// on Products…), elsewhere a new booking on the calendar; not for
// therapists or the platform's owner. A page opened with ?new=1 opens its
// form once. And the chat button: once a page is scrolled from its top it
// stays out of the way until back at the top. PH2.6–PH2.9.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import { defineComponent, h, type Component } from "vue";
import { createRouter, createMemoryHistory } from "vue-router";
import PhoneTabBar from "../../client/src/components/phone/PhoneTabBar.vue";
import FloatingChat from "../../client/src/components/FloatingChat.vue";
import ClientsView from "../../client/src/views/ClientsView.vue";
import ProductsView from "../../client/src/views/ProductsView.vue";
import GiftCardsView from "../../client/src/views/GiftCardsView.vue";
import ServicesView from "../../client/src/views/ServicesView.vue";
import StaffView from "../../client/src/views/StaffView.vue";
import ExpensesView from "../../client/src/views/ExpensesView.vue";
import PackageTypesView from "../../client/src/views/PackageTypesView.vue";
import MembershipTiersView from "../../client/src/views/MembershipTiersView.vue";
import { useChatStore } from "../../client/src/stores/chat";
import { fakeServer, mountScreen, saveLogin, settle } from "./helpers";

const Page = defineComponent({ render: () => h("div", "page") });
const routerAt = async (path: string, component: Component = Page) => {
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/:rest(.*)*", component }] });
  await router.push(path);
  return router;
};
const login = (role: string) => {
  localStorage.clear();
  saveLogin({ id: "u1", role, shop_id: "s1", shop_name: "Pure Spa" });
  setActivePinia(createPinia());
  fakeServer({ "GET /api/v1/clients": { body: { clients: [], total: 0 } } });
};
const byId = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const mounted: { unmount: () => void }[] = [];

beforeEach(() => vi.stubGlobal("innerWidth", 390));
afterEach(() => {
  while (mounted.length) mounted.pop()!.unmount();
  document.body.innerHTML = "";
  vi.stubGlobal("innerWidth", 1024);
});

describe("PH2.6 the + in the middle of the tab bar", () => {
  test("between the two halves of the tabs, for the front desk and admins", async () => {
    for (const role of ["admin", "frontdesk"]) {
      login(role);
      mounted.push(mountScreen(PhoneTabBar, { router: await routerAt("/app/clients") }));
      await settle();
      const order = [...byId("phone-tabs")!.children].map((c) => (c.querySelector('[data-testid="phone-plus"]') ? "+" : c.getAttribute("data-testid")));
      expect(order).toEqual(["phone-tab-calendar", "phone-tab-clients", "+", "phone-tab-money", "phone-tab-more"]);
      mounted.pop()!.unmount();
    }
  });

  test("none for therapists (the calendar is read-only for them) or the platform's owner", async () => {
    for (const role of ["staff", "owner"]) {
      login(role);
      mounted.push(mountScreen(PhoneTabBar, { router: await routerAt("/app/profile") }));
      await settle();
      expect(byId("phone-plus")).toBeNull();
      mounted.pop()!.unmount();
    }
  });
});

describe("PH2.7 where the + leads", () => {
  test.each([
    ["/app/scheduler", "/app/scheduler"],
    ["/app/clients", "/app/clients"],
    ["/app/products", "/app/products"],
    ["/app/gift-cards", "/app/gift-cards"],
    ["/app/services", "/app/services"],
    ["/app/staff", "/app/staff"],
    ["/app/expenses", "/app/expenses"],
    ["/app/packages", "/app/packages"],
    ["/app/membership-tiers", "/app/membership-tiers"],
    // No "new" form here: a new booking.
    ["/app/daily-report", "/app/scheduler"],
    ["/app/more", "/app/scheduler"],
  ])("on %s: the new form of %s", async (from, to) => {
    login("admin");
    const router = await routerAt(from);
    mounted.push(mountScreen(PhoneTabBar, { router }));
    await settle();
    byId("phone-plus")!.click();
    await settle();
    expect(router.currentRoute.value.path).toBe(to);
    expect(router.currentRoute.value.query.new).toBe("1");
  });
});

describe("PH2.8 a page opened from the + opens its new form, once", () => {
  test.each([
    ["/app/clients", ClientsView],
    ["/app/products", ProductsView],
    ["/app/gift-cards", GiftCardsView],
    ["/app/services", ServicesView],
    ["/app/staff", StaffView],
    ["/app/expenses", ExpensesView],
    ["/app/packages", PackageTypesView],
    ["/app/membership-tiers", MembershipTiersView],
  ])("%s", async (path, view) => {
    login("admin");
    const router = await routerAt(`${path}?new=1`, view);
    mounted.push(mountScreen(defineComponent({ render: () => h(view) }), { router }));
    for (let i = 0; i < 3; i++) await settle();
    expect(document.querySelector(".p-dialog")).not.toBeNull();
    // Dropped, so going back or reloading doesn't open it again.
    expect(router.currentRoute.value.query.new).toBeUndefined();
  });

  test("without ?new=1 the page opens as usual", async () => {
    login("admin");
    const router = await routerAt("/app/products", ProductsView);
    mounted.push(mountScreen(defineComponent({ render: () => h(ProductsView) }), { router }));
    for (let i = 0; i < 3; i++) await settle();
    expect(document.querySelector(".p-dialog")).toBeNull();
  });
});

describe("PH2.9 the chat button stays out of the way once a page is scrolled", () => {
  const openChat = async () => {
    login("frontdesk");
    const router = await routerAt("/app/clients");
    mounted.push(mountScreen(FloatingChat, { router }));
    await settle();
    return router;
  };
  const tucked = () => document.querySelector(".floating-chat")!.classList.contains("tucked");
  const scrollBox = () => {
    const box = document.createElement("div");
    document.body.appendChild(box);
    return async (top: number) => {
      box.scrollTop = top;
      box.dispatchEvent(new Event("scroll"));
      await settle();
    };
  };

  test("hidden from the first scroll down, still hidden when it stops or goes up a little; back at the top", async () => {
    await openChat();
    expect(useChatStore().isMinimized).toBe(true);
    const scroll = scrollBox();
    await scroll(200);
    expect(tucked()).toBe(true);
    await new Promise((r) => setTimeout(r, 1000)); // stopped scrolling
    expect(tucked()).toBe(true);
    await scroll(80);
    expect(tucked()).toBe(true);
    await scroll(0);
    expect(tucked()).toBe(false);
  });

  test("back on another page", async () => {
    const router = await openChat();
    await scrollBox()(200);
    expect(tucked()).toBe(true);
    await router.push("/app/products");
    await settle();
    expect(tucked()).toBe(false);
  });
});
