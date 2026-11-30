// List pages on a phone (design B, docs/mobile/MOBILE_PLAN.md step 6): a
// search box, one list that loads more as it scrolls, a row opens the item,
// ⋯ its actions, + a new one. Computers keep their tables. PH6.1–PH6.n.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import ClientsView from "../../client/src/views/ClientsView.vue";
import el from "../../client/src/i18n/locales/el";
import { fakeServer, mountScreen, saveLogin, settle } from "./helpers";

const byId = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const all = (id: string) => [...document.querySelectorAll<HTMLElement>(`[data-testid="${id}"]`)];
const click = async (e: HTMLElement | null) => {
  e!.click();
  await settle();
};
const client = (n: number, extra: Record<string, any> = {}) => ({ id: `c${n}`, first_name: `ELENI${n}`, last_name: "PAPA", phone: `69000000${String(n).padStart(2, "0")}`, email: null, outstanding_balance: 0, ...extra });

// IntersectionObserver isn't in this browser-like page: the test calls it.
let seen: ((entries: any[]) => void) | null = null;
class FakeObserver {
  constructor(cb: (entries: any[]) => void) {
    seen = cb;
  }
  observe() {}
  disconnect() {}
}

beforeEach(() => {
  vi.stubGlobal("innerWidth", 390);
  vi.stubGlobal("IntersectionObserver", FakeObserver);
  seen = null;
});
afterEach(() => vi.stubGlobal("innerWidth", 1024));

const openClients = async (pages: Record<string, any[]>, total: number, role = "frontdesk") => {
  saveLogin({ id: "u1", role, shop_id: "s1" });
  const server = fakeServer({
    "GET /api/v1/clients": (url: string) => {
      const offset = new URL(url, "http://x").searchParams.get("offset") || "0";
      return { body: { clients: pages[offset] || [], total } };
    },
    "GET /api/v1/shop/settings": { body: {} },
    "POST /api/v1/clients/c1/invite": { body: { success: true } },
  });
  const wrapper = mountScreen(ClientsView);
  await settle();
  return { server, wrapper };
};

describe("PH6.1 the clients list on a phone", () => {
  test("one row per client: name, phone, a debt in red; no table", async () => {
    await openClients({ "0": [client(1), client(2, { outstanding_balance: 20 })] }, 2);
    expect(byId("clients-phone")).not.toBeNull();
    expect(document.querySelector(".p-datatable")).toBeNull();
    const rows = all("clients-phone-row").map((r) => r.textContent!.replace(/\s+/g, " "));
    expect(rows[0]).toContain("ELENI1 PAPA");
    expect(rows[0]).toContain("690 000 0001");
    expect(all("clients-phone-debt").map((d) => d.textContent!.replace(/\s+/g, " ").trim())).toEqual(["20,00 €"]);
  });

  test("scrolling to the end loads the next page onto the list, until all are there", async () => {
    const first = Array.from({ length: 30 }, (_, i) => client(i + 1));
    const { server } = await openClients({ "0": first, "30": [client(31), client(32)] }, 32);
    expect(all("clients-phone-row")).toHaveLength(30);
    seen!([{ isIntersecting: true }]);
    await settle();
    expect(all("clients-phone-row")).toHaveLength(32);
    expect(server.called("GET", "/api/v1/clients").map((c: any) => new URL(c.url, "http://x").searchParams.get("offset"))).toEqual(["0", "30"]);
    seen!([{ isIntersecting: true }]);
    await settle();
    expect(server.called("GET", "/api/v1/clients")).toHaveLength(2); // all 32 are there
  });

  test("the search goes to the server and starts the list again", async () => {
    const { server } = await openClients({ "0": [client(1)] }, 1);
    const box = byId("clients-phone-search") as HTMLInputElement;
    box.value = "papa";
    box.dispatchEvent(new Event("input"));
    await new Promise((r) => setTimeout(r, 400)); // the search waits 300 ms for typing to stop
    await settle();
    const last = server.called("GET", "/api/v1/clients").pop();
    expect(new URL(last.url, "http://x").searchParams.get("search")).toBe("papa");
    expect(new URL(last.url, "http://x").searchParams.get("offset")).toBe("0");
  });

  test("⋯ offers the profile, a call, the portal invitation and (shop admins) deleting", async () => {
    const { server } = await openClients({ "0": [client(1, { email: "eleni@example.com" })] }, 1);
    await click(all("clients-phone-more")[0]);
    const actions = byId("clients-phone-actions")!.textContent!;
    expect(actions).toContain(el.clients.actions.viewProfile);
    expect(actions).toContain("690 000 0001");
    expect(byId("clients-phone-delete")).not.toBeNull(); // the front desk is a shop admin
    await click(byId("clients-phone-invite"));
    expect(server.called("POST", "/api/v1/clients/c1/invite")).toHaveLength(1);
    expect(byId("clients-phone-actions")).toBeNull();
  });

  test("+ opens the new-client form", async () => {
    await openClients({ "0": [] }, 0);
    expect(byId("clients-phone-empty")!.textContent).toBe(el.clients.empty.title);
    await click(byId("clients-new"));
    expect(document.querySelector('[data-testid="gender-picker"]')).not.toBeNull();
  });
});

describe("PH6.0 a computer keeps the table", () => {
  test("1024px: the table, no phone list", async () => {
    vi.stubGlobal("innerWidth", 1024);
    await openClients({ "0": [client(1)] }, 1);
    expect(byId("clients-phone")).toBeNull();
    expect(document.querySelector(".p-datatable")).not.toBeNull();
  });
});

// The shared phone list (components/phone/PhoneItemList.vue) every other list page uses.
import { defineComponent, h } from "vue";
import PhoneItemList from "../../client/src/components/phone/PhoneItemList.vue";

describe("PH6.2 the shared phone list", () => {
  const items = [
    { id: 1, name: "Ελένη Παπαδοπούλου", role: "Θεραπεύτρια" },
    { id: 2, name: "Νίκος Δημητρίου", role: "Υποδοχή" },
  ];
  const mountList = (extra: Record<string, any> = {}) => {
    const opened = vi.fn();
    const added = vi.fn();
    const ran = vi.fn();
    mountScreen(
      defineComponent({
        render: () =>
          h(PhoneItemList as any, {
            items,
            testid: "things",
            keyOf: (x: any) => x.id,
            row: (x: any) => ({ title: x.name, subtitle: x.role, aside: x.id === 1 ? "€10" : undefined, asideTone: "ok" }),
            actions: () => [{ label: "Κάνε κάτι", icon: "pi pi-check", run: ran }],
            addLabel: "Νέο",
            onOpen: opened,
            onAdd: added,
            ...extra,
          }),
      }),
    );
    return { opened, added, ran };
  };

  test("a row per item; the search ignores accents and case; nothing found says so", async () => {
    mountList();
    await settle();
    expect(all("things-row")).toHaveLength(2);
    expect(all("things-aside").map((a) => a.textContent)).toEqual(["€10"]);
    const box = byId("things-search") as HTMLInputElement;
    box.value = "ελενη";
    box.dispatchEvent(new Event("input"));
    await settle();
    expect(all("things-row").map((r) => r.textContent)).toEqual([expect.stringContaining("Ελένη")]);
    box.value = "υποδοχη";
    box.dispatchEvent(new Event("input"));
    await settle();
    expect(all("things-row").map((r) => r.textContent)).toEqual([expect.stringContaining("Νίκος")]);
    box.value = "zzz";
    box.dispatchEvent(new Event("input"));
    await settle();
    expect(byId("things-empty")).not.toBeNull();
  });

  test("a row opens its item; ⋯ runs an action on it and closes; + adds", async () => {
    const { opened, added, ran } = mountList();
    await settle();
    await click(all("things-row")[1].querySelector("button"));
    expect(opened).toHaveBeenCalledWith(items[1]);
    await click(all("things-more")[0]);
    [...byId("things-actions")!.querySelectorAll<HTMLElement>("button")][0].click();
    await settle();
    expect(ran).toHaveBeenCalledWith(items[0]);
    expect(byId("things-actions")).toBeNull();
    await click(byId("things-add"));
    expect(added).toHaveBeenCalled();
  });
});

describe("PH6.3 every list page has the phone list, and keeps its table on a computer", () => {
  const PAGES: [string, string, string][] = [
    ["GiftCardsView", "giftcards-phone", "admin"],
    ["ProductsView", "products-phone", "admin"],
    ["ServicesView", "services-phone", "admin"],
    ["StaffView", "staff-phone", "admin"],
    ["PackageTypesView", "packages-phone", "admin"],
    ["MembershipTiersView", "tiers-phone", "admin"],
    ["ShopsView", "shops-phone", "owner"],
    ["DemoRequestsView", "demo-phone", "owner"],
  ];
  test.each(PAGES)("%s", async (page, testid, role) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const View = (await import(`../../client/src/views/${page}.vue`)).default;
    saveLogin({ id: "u1", role, shop_id: "s1" });
    fakeServer();
    const phone = mountScreen(View);
    await settle();
    expect(byId(testid)).not.toBeNull();
    phone.unmount();
    vi.stubGlobal("innerWidth", 1024);
    mountScreen(View);
    await settle();
    expect(byId(testid)).toBeNull();
  });
});
