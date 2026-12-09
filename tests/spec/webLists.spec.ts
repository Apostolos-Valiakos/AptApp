// WD5 (docs/redesign/WEB_REDESIGN_PLAN.md step 5): the list pages in the new
// computer design. The header sits on the page without its icon box: a small
// count above the serif title and, where a page has one, its description
// under it; the table and its paging stay as they are (one white card). The
// filled green save buttons take the shop's colour. «Κλασική» and phones are
// unchanged: no new count, the icon box stays.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import ClientsView from "../../client/src/views/ClientsView.vue";
import ProductsView from "../../client/src/views/ProductsView.vue";
import PackageTypesView from "../../client/src/views/PackageTypesView.vue";
import { WEB_DESIGN_CLASS, useThemeStore } from "../../client/src/stores/themes";
import el from "../../client/src/i18n/locales/el";
import { fakeServer, mountScreen, saveLogin, settle } from "./helpers";

const $ = (sel: string) => document.querySelector<HTMLElement>(sel);
const text = (sel: string) => $(sel)?.textContent?.replace(/\s+/g, " ").trim();
const client = (n: number) => ({ id: `c${n}`, first_name: `ELENI${n}`, last_name: "PAPA", phone: "6900000000", email: null, outstanding_balance: 0 });
const product = (n: number) => ({ id: `p${n}`, name: `Oil ${n}`, variations: [{ id: `v${n}`, variation_name: "100ml", price: 10, stock_quantity: 3 }] });

beforeEach(() => {
  vi.stubGlobal("innerWidth", 1440);
});
afterEach(() => {
  document.documentElement.classList.remove(WEB_DESIGN_CLASS);
  vi.stubGlobal("innerWidth", 1024);
});

const open = async (screen: any, design: "new" | "classic", role = "admin") => {
  saveLogin({ id: "u1", role, shop_id: "s1" });
  fakeServer({
    "GET /api/v1/clients": { body: { clients: [client(1), client(2)], total: 7750 } },
    "GET /api/v1/shop/settings": { body: {} },
    "GET /api/v1/products": { body: [product(1), product(2), product(3)] },
    "GET /api/v1/package-types": { body: [{ id: "k1", name: "5 sauna", service_id: "s", service_name: "Sauna", visits: 5, price: 100, is_active: true }] },
    "GET /api/v1/services": { body: [] },
  });
  vi.spyOn(console, "error").mockImplementation(() => {});
  const wrapper = mountScreen(screen);
  useThemeStore().applyDesign(design);
  await settle();
  return wrapper;
};

describe("WD5 the list pages in the new design", () => {
  test("Πελάτες: its count above the serif title; the table and paging stay", async () => {
    await open(ClientsView, "new");
    expect(text("[data-w=list-title]")).toBe(el.clients.title);
    expect(text("[data-w=list-count]")).toBe(el.clients.subtitle.replace("{count}", "7750"));
    // The count comes first on the page (CSS order), the title after it.
    expect($("[data-w=list-titles]")).not.toBeNull();
    expect($("[data-w=list-plain] .p-datatable")).not.toBeNull();
    expect($("[data-w=list-plain] .p-paginator")).not.toBeNull();
  });

  test("Προϊόντα: a new count, and today's description kept under the title", async () => {
    await open(ProductsView, "new");
    expect(text("[data-w=list-count]")).toBe("3 προϊόντα");
    expect(text("[data-w=list-desc]")).toBe(el.products.subtitle);
  });

  test("Πακέτα: one item counted in the singular", async () => {
    await open(PackageTypesView, "new");
    expect(text("[data-w=list-count]")).toBe("1 πακέτο");
    expect(text("[data-w=list-desc]")).toBe(el.packages.subtitle);
  });
});

describe("WD5 unchanged where the new design doesn't apply", () => {
  test("«Κλασική»: no new count on Προϊόντα, the description as today", async () => {
    await open(ProductsView, "classic");
    expect($("[data-w=list-count]")).toBeNull();
    expect(text("[data-w=list-desc]")).toBe(el.products.subtitle);
    expect($("[data-w=list-icon]")).not.toBeNull();
  });

  test("phones keep their own list, whatever the user chose", async () => {
    vi.stubGlobal("innerWidth", 390);
    await open(ProductsView, "new");
    expect($("[data-testid=products-phone]")).not.toBeNull();
    expect($("[data-w=list-count]")).toBeNull();
  });
});

describe("WD5 the styles", () => {
  const css = fs.readFileSync(path.join(__dirname, "../../client/src/assets/web.css"), "utf8");
  test("the header without its icon box, the count above the title", () => {
    expect(css).toMatch(/\.w-design \[data-w="list-icon"\] \{\s*display: none;/);
    expect(css).toMatch(/\.w-design \[data-w="list-count"\] \{\s*order: -1;/);
  });
  test("row icons grey, red on hover for delete; filled green buttons in the shop's colour", () => {
    // Only the actions column (the last), so a row's other buttons (stock +/−) keep their colour.
    expect(css).toMatch(/td:last-child \.p-button-text\.p-button-icon-only,\s*\.w-design \[data-w="row-actions"\] > button \{\s*color: var\(--w-muted\);/);
    expect(css).toMatch(/\[data-w="row-delete"\]:hover \{\s*color: var\(--w-bad\);/);
    expect(css).toMatch(/\.w-design \.p-button-success:not\(\.p-button-outlined\):not\(\.p-button-text\):not\(\.p-button-link\) \{\s*background: var\(--w-acc\);/);
  });
});
