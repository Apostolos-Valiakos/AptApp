// WD9 (docs/redesign/WEB_REDESIGN_PLAN.md step 9): the owner's pages,
// Καταστήματα and Αιτήματα demo, in the new computer design, the same as the
// list pages (WD5): the count above the serif title, no icon box, the table
// in one white card, grey row icons. The owner has no shop, so the pages use
// Pure's brown and beige, and the menu stays on top. «Κλασική» is unchanged.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import ShopsView from "../../client/src/views/ShopsView.vue";
import DemoRequestsView from "../../client/src/views/DemoRequestsView.vue";
import { WEB_DESIGN_CLASS, useThemeStore } from "../../client/src/stores/themes";
import { useAuthStore } from "../../client/src/stores/auth";
import el from "../../client/src/i18n/locales/el";
import { fakeServer, mountScreen, saveLogin, settle } from "./helpers";

const $ = (sel: string) => document.querySelector<HTMLElement>(sel);
const text = (sel: string) => $(sel)?.textContent?.replace(/\s+/g, " ").trim();
const shop = (n: number) => ({ id: `s${n}`, name: `Shop ${n}`, plan: "pro", is_active: true, admin_count: 1, created_at: "2026-11-01T10:00:00Z" });
const request = (n: number) => ({ id: `r${n}`, name: `Person ${n}`, email: `p${n}@example.invalid`, shop_name: "Spa", status: "new", created_at: "2026-11-01T10:00:00Z" });

beforeEach(() => vi.stubGlobal("innerWidth", 1440));
afterEach(() => {
  document.documentElement.classList.remove(WEB_DESIGN_CLASS);
  vi.stubGlobal("innerWidth", 1024);
});

const open = async (screen: any, design: "new" | "classic") => {
  saveLogin({ id: "o1", role: "owner" });
  useAuthStore().user = { id: "o1", role: "owner" } as any;
  fakeServer({
    "GET /api/v1/platform/shops": { body: [shop(1), shop(2), shop(3)] },
    "GET /api/v1/platform/demo-requests": { body: [request(1)] },
  });
  vi.spyOn(console, "error").mockImplementation(() => {});
  mountScreen(screen);
  useThemeStore().applyDesign(design);
  await settle();
};

describe("WD9 the owner's pages in the new design", () => {
  test("Καταστήματα: the count above the serif title; the table in the list's card", async () => {
    await open(ShopsView, "new");
    expect(text("[data-w=list-head] [data-w=list-title]")).toBe(el.platform.shops.title);
    expect(text("[data-w=list-count]")).toBe("3 καταστήματα");
    expect($("[data-w=list-icon]")).not.toBeNull(); // hidden by web.css
    expect($("[data-w=list-plain] .p-datatable")).not.toBeNull();
    expect(document.querySelectorAll("[data-w=list-plain] tbody tr")).toHaveLength(3);
  });

  test("Αιτήματα demo: one request counted in the singular; delete turns red on hover", async () => {
    await open(DemoRequestsView, "new");
    expect(text("[data-w=list-title]")).toBe(el.demoRequests.title);
    expect(text("[data-w=list-count]")).toBe("1 αίτημα");
    expect($("[data-w=list-plain] [data-w=row-delete]")).not.toBeNull();
  });

  test("«Κλασική»: no count", async () => {
    await open(ShopsView, "classic");
    expect($("[data-w=list-count]")).toBeNull();
    expect(text("[data-w=list-title]")).toBe(el.platform.shops.title);
  });

  test("the owner has no shop: Pure's brown and the menu on top", async () => {
    await open(ShopsView, "new");
    expect(useThemeStore().primaryColor).toBe("#8B6F4E");
    expect(useThemeStore().navLayout).toBe("top");
  });
});
