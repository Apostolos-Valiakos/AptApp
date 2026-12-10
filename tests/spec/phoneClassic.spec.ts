// WD9b (docs/redesign/WEB_REDESIGN_PLAN.md step 9b): the phone's own choice
// between the phone design and the classic look of before it (the
// `pure_changes` branch), kept on the account apart from the computer's.
// Phones start on the phone design. Classic: the computer pages shrunk down
// with the top bar's ☰ menu, the calendar's compact toolbar and day strip, a
// tapped booking opening the full dialog, Προϊόντα's cards; phone.css off.
// Only signed-in staff in the browser: the login, a client's portal and the
// Android app keep the phone design.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { createPinia, setActivePinia } from "pinia";
import { defineComponent, h } from "vue";
import { createRouter, createMemoryHistory } from "vue-router";
import realRouter from "../../client/src/router";
import Layout from "../../client/src/components/Layout.vue";
import ProfileView from "../../client/src/views/profileView.vue";
import ProductsView from "../../client/src/views/ProductsView.vue";
import ClientsView from "../../client/src/views/ClientsView.vue";
import SchedulerView from "../../client/src/views/SchedulerView.vue";
import { useThemeStore } from "../../client/src/stores/themes";
import { useAuthStore } from "../../client/src/stores/auth";
import { clearOfflineData } from "../../client/src/offline/queue";
import el from "../../client/src/i18n/locales/el";
import { errorToasts, fakeServer, mountScreen, saveLogin, settle, type Handler } from "./helpers";

const calendarApi = new Proxy<Record<string, any>>(
  { el: document.createElement("div"), view: { title: "", type: "resourceTimeGridDay" } },
  { get: (t, k: string) => (k in t ? t[k] : (t[k] = vi.fn())) },
);
vi.mock("@fullcalendar/vue3", () => ({
  default: defineComponent({
    name: "FullCalendar",
    props: ["options"],
    setup(_, { expose }) {
      expose({ getApi: () => calendarApi });
      return () => h("div", { "data-testid": "calendar" });
    },
  }),
}));

const $ = (sel: string) => document.querySelector<HTMLElement>(sel);
const byId = (id: string) => $(`[data-testid="${id}"]`);
const login = (role: string, phone?: "classic" | "new", routes: Record<string, Handler> = {}) => {
  localStorage.clear();
  saveLogin({ id: "u1", role, shop_id: "s1", shop_name: "Pure Spa", ...(phone ? { ui_phone_design: phone } : {}) });
  setActivePinia(createPinia());
  return fakeServer(routes);
};

beforeEach(async () => {
  vi.stubGlobal("innerWidth", 390);
  await clearOfflineData();
});
afterEach(() => vi.stubGlobal("innerWidth", 1024));

describe("WD9b who gets the classic phone look", () => {
  test("the phone design until switched; classic only for signed-in staff who chose it", () => {
    login("frontdesk");
    expect(useThemeStore().phoneDesign).toBe("new");
    expect(useThemeStore().phoneClassic).toBe(false);
    login("frontdesk", "classic");
    expect(useThemeStore().phoneClassic).toBe(true);
    login("client", "classic");
    expect(useThemeStore().phoneClassic).toBe(false);
    localStorage.clear();
    setActivePinia(createPinia());
    expect(useThemeStore().phoneClassic).toBe(false); // the login page
  });

  test("the switch saves the phone's choice alone, shows at once, and is put back if refused", async () => {
    const server = login("admin", undefined, { "PUT /api/v1/profile/design": { body: {} } });
    await useThemeStore().savePhoneDesign("classic");
    expect(server.called("PUT", "/api/v1/profile/design").map((c) => c.body)).toEqual([{ phone_design: "classic" }]);
    expect(useThemeStore().phoneClassic).toBe(true);
    expect(useThemeStore().design).toBe("classic"); // the computer's is untouched
    expect(JSON.parse(localStorage.getItem("user")!).ui_phone_design).toBe("classic");

    login("admin", undefined, { "PUT /api/v1/profile/design": { status: 500, body: {} } });
    await useThemeStore().savePhoneDesign("classic").catch(() => {});
    expect(useThemeStore().phoneDesign).toBe("new");
  });

  test("the server's choice arrives with the theme", async () => {
    login("admin", undefined, {
      "GET /api/v1/profile/design": { body: { design: "classic", phone_design: "classic" } },
      "GET /api/v1/shop": { body: {} },
    });
    useAuthStore().token = "token-admin";
    await useThemeStore().fetchAndApplyTheme();
    expect(useThemeStore().phoneClassic).toBe(true);
  });
});

describe("WD9b the switch on the phone's settings page", () => {
  const routes = {
    "GET /api/v1/profile": { body: { user_id: "u1", username: "maria", role: "admin", shop_name: "Pure" } },
    "GET /api/v1/contests": { body: [] },
    "GET /api/v1/broadcasts": { body: [] },
    "GET /api/v1/discount-codes": { body: [] },
    "GET /api/v1/discounts/usage": { body: [] },
    "PUT /api/v1/profile/design": { body: {} },
  };

  test("a phone shows the phone's switch (not the computer's); flipping it saves the phone's choice", async () => {
    const server = login("admin", undefined, routes);
    vi.spyOn(console, "error").mockImplementation(() => {});
    mountScreen(ProfileView);
    await settle();
    expect(byId("design-card")).toBeNull();
    expect(byId("phone-design-card")!.textContent).toContain(el.profile.design.phoneNote);
    byId("phone-design-card")!.querySelector<HTMLInputElement>("[data-testid=design-switch] input")!.click();
    await settle();
    expect(server.called("PUT", "/api/v1/profile/design").map((c) => c.body)).toEqual([{ phone_design: "classic" }]);
    expect(useThemeStore().phoneClassic).toBe(true);
  });

  test("in classic the same switch is there, to come back", async () => {
    login("admin", "classic", routes);
    vi.spyOn(console, "error").mockImplementation(() => {});
    mountScreen(ProfileView);
    await settle();
    expect(byId("phone-design-card")!.querySelector<HTMLInputElement>("[data-testid=design-switch] input")!.checked).toBe(false);
    expect(byId("profile-account")).toBeNull(); // the phone design's language/logout rows
  });

  test("a refused switch says so", async () => {
    login("admin", undefined, { ...routes, "PUT /api/v1/profile/design": { status: 500, body: {} } });
    vi.spyOn(console, "error").mockImplementation(() => {});
    mountScreen(ProfileView);
    await settle();
    byId("phone-design-card")!.querySelector<HTMLInputElement>("[data-testid=design-switch] input")!.click();
    await settle();
    expect(errorToasts()).toBeGreaterThan(0);
    expect(useThemeStore().phoneClassic).toBe(false);
  });
});

describe("WD9b the classic phone's pages", () => {
  const Page = defineComponent({ render: () => h("div", { "data-testid": "page" }, "page") });
  const openLayout = async () => {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: "/app/:rest(.*)*", component: Layout, children: [{ path: "", component: Page }] }],
    });
    await router.push("/app/clients");
    mountScreen(defineComponent({ render: () => h(Layout) }), { router });
    await settle();
  };

  test("the layout: the top bar with ☰ (even where the shop chose the side menu), no phone header or tab bar", async () => {
    login("frontdesk", "classic");
    useThemeStore().navLayout = "side";
    await openLayout();
    expect(byId("side-menu")).toBeNull();
    expect($("[data-shell]")!.dataset.shell).toBe("top");
    expect(byId("phone-tabs")).toBeNull();
    expect(byId("phone-header-title")).toBeNull();
    expect($("nav.sticky")).not.toBeNull();
    expect($(".pi-bars")).not.toBeNull();
    // ☰ lists the settings, where the switch back is.
    $(".pi-bars")!.closest("button")!.click();
    await settle();
    expect(byId("menu-profile")!.getAttribute("href")).toBe("/app/profile");
  });

  test("the phone design keeps its header and tab bar", async () => {
    login("frontdesk", "new");
    await openLayout();
    expect(byId("phone-tabs")).not.toBeNull();
  });

  test("«Περισσότερα» goes to the calendar, as on a computer", async () => {
    login("frontdesk", "classic");
    await realRouter.push("/signup");
    await realRouter.push("/app/more");
    expect(realRouter.currentRoute.value.path).toBe("/app/scheduler");
  });

  test("Προϊόντα: the cards of before, not the phone list", async () => {
    login("admin", "classic", { "GET /api/v1/products": { body: [{ id: "p1", name: "Oil", variations: [{ id: "v1", variation_name: "100ml", price: 10, stock_quantity: 3 }] }] } });
    mountScreen(ProductsView);
    await settle();
    expect(byId("products-phone")).toBeNull();
    expect(byId("product-cards")!.textContent).toContain("Oil");
  });

  test("Πελάτες: the table, not the phone list", async () => {
    login("admin", "classic", { "GET /api/v1/clients": { body: { clients: [], total: 0 } } });
    mountScreen(ClientsView);
    await settle();
    expect(byId("clients-phone")).toBeNull();
    expect($(".p-datatable")).not.toBeNull();
  });
});

describe("WD9b the classic phone's calendar", () => {
  const dialogStub = (name: string) =>
    defineComponent({ name, props: ["visible", "appointment", "staffList"], emits: ["save", "update:visible", "freed"], render: () => h("div") });
  const stubs = {
    BookingDialog: dialogStub("BookingDialog"),
    StaffReorderDialog: dialogStub("StaffReorderDialog"),
    AppointmentSwapDialog: true,
    ClientSearchDialog: true,
    ClientQuickProfileDialog: true,
    ClientProfileDialog: true,
    AppointmentHoverCard: true,
  };
  const open = async (phone: "classic" | "new") => {
    login("frontdesk", phone, {
      "GET /api/v1/staff": { body: [{ id: "st1", name: "Anna K", sort_order: 1, is_active: true }] },
      "GET /api/v1/services": { body: [] },
      "GET /api/v1/working-hours": { body: [] },
      "GET /api/v1/time-off": { body: [] },
      "GET /api/v1/appointments": { body: [] },
    });
    const wrapper = mountScreen(SchedulerView, { stubs });
    await settle();
    return wrapper;
  };

  test("the compact toolbar, its ⋮ menu and the day strip; no phone header, list or sheet", async () => {
    await open("classic");
    expect(byId("calendar-toolbar")).not.toBeNull();
    expect($(`[aria-label="${el.scheduler.mobile.menu}"]`)).not.toBeNull();
    expect(document.querySelectorAll(".grid-cols-7 button")).toHaveLength(7);
    expect(byId("phone-header-title")).toBeNull();
    expect(byId("phone-grid")).toBeNull();
    expect(byId("phone-new-booking")).toBeNull();
  });

  test("a tapped booking opens the full dialog, not the sheet", async () => {
    const wrapper = await open("classic");
    const options = wrapper.findComponent({ name: "FullCalendar" }).props("options") as any;
    const appointment = { id: "a1", services: [] };
    options.eventClick({ event: { start: new Date(), end: new Date(), extendedProps: { fullAppointment: appointment } }, jsEvent: new MouseEvent("click") });
    await settle();
    expect(byId("booking-sheet")).toBeNull();
    expect(wrapper.findComponent({ name: "BookingDialog" }).props("visible")).toBe(true);
  });

  test("a staff column's header: the name in a pill, as before; the phone design's round with initials and the count", async () => {
    const header = async (phone: "classic" | "new") => {
      const wrapper = await open(phone);
      const options = wrapper.findComponent({ name: "FullCalendar" }).props("options") as any;
      const html = options.resourceLabelContent({ resource: { id: "st1", title: "Anna K", extendedProps: {} } }).html as string;
      wrapper.unmount();
      return html;
    };
    const classic = await header("classic");
    expect(classic).toContain("rounded-lg");
    expect(classic).toContain("Anna K");
    expect(classic).not.toContain("phone-col-head");
    expect(await header("new")).toContain("phone-col-head");
  });

  test("the phone design keeps its own header and no toolbar", async () => {
    await open("new");
    expect(byId("calendar-toolbar")).toBeNull();
    expect(byId("phone-header-title")).not.toBeNull();
  });
});

describe("WD9b phone.css is only for the phone design", () => {
  test("every rule in its phone-width blocks starts at :root:not(.ph-classic)", () => {
    const css = fs.readFileSync(path.join(__dirname, "../../client/src/assets/phone.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    const blocks = css.split("@media (max-width: 767px)").slice(1);
    expect(blocks.length).toBeGreaterThan(0);
    for (const block of blocks) {
      const body = block.slice(block.indexOf("{") + 1);
      let depth = 0;
      let selector = "";
      for (const ch of body) {
        if (depth === 0 && ch === "}") break;
        if (ch === "{") {
          if (depth === 0) for (const s of selector.split(",")) expect(s.trim(), s).toMatch(/^(:root:not\(\.ph-classic\)|html:not\(\.ph-classic\))/);
          depth++;
          selector = "";
        } else if (ch === "}") {
          depth--;
          selector = "";
        } else if (depth === 0) selector += ch;
      }
    }
  });
});
