// Paying a booking in full with a way per service and product, so the cash
// filter (Ctrl+1) hides only what was paid in cash: a service paid by card
// stays on the calendar when its product was paid in cash. IW1–IW7.
import { beforeEach, describe, expect, test, vi } from "vitest";
import { defineComponent, h } from "vue";
import BookingDialog from "../../client/src/components/BookingDialog.vue";
import { clearOfflineData } from "../../client/src/offline/queue";
import { useSettingsStore } from "../../client/src/stores/settings";
import el from "../../client/src/i18n/locales/el";
import { fakeServer, mountScreen, pageText, saveLogin, settle } from "./helpers";

const MONDAY = "2026-11-02";
const staff = [{ id: "st1", name: "Anna", sort_order: 1, is_active: true, working_hours_enabled: true }];
const workingHours = [{ staff_id: "st1", day_of_week: 1, start_time: "09:00:00", end_time: "17:00:00", effective_from: "2020-01-01" }];
const allProducts = [{ id: "p1", name: "Oil", variations: [{ id: "pv1", variation_name: "100ml", price: 46, stock_quantity: 10 }] }];
const booking = (extra: any = {}) => ({
  id: "a1",
  version: 2,
  status: "confirmed",
  start_time: `${MONDAY}T10:00:00`,
  payment_status: "unpaid",
  deposit_amount: 0,
  client_id: "c1",
  first_name: "Eleni",
  last_name: "P",
  services: [{ service_id: "svc", staff_id: "st1", start_time: `${MONDAY}T10:00:00`, duration_minutes: 60, price: 49, charged: 49 }],
  products: [{ product_id: "pv1", quantity: 1, price: 46 }],
  ...extra,
});

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${MONDAY}T08:00:00`) });
  fakeServer();
  await clearOfflineData();
});

const q = (id: string) => document.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
const seen = (id: string) => {
  const found = q(id);
  if (!found) return false;
  for (let e: HTMLElement | null = found; e; e = e.parentElement) if (e.style.display === "none") return false;
  return true;
};
const click = async (id: string) => {
  q(id)!.click();
  await settle();
};
const open = async (appt: any, { balance = 0, toCharge = true } = {}) => {
  saveLogin({ id: "u1", role: "admin", shop_id: "s1" });
  const server = fakeServer({
    "GET /api/v1/clients": { body: [{ id: "c1", first_name: "Eleni", last_name: "P", full_name: "Eleni P" }] },
    "GET /api/v1/clients/c1/balance": { body: { balance } },
    "PUT /api/v1/appointments/a1": { body: { id: "a1", version: 3 } },
    "POST /api/v1/transactions": { body: { success: true, new_balance: 0, appointment_version: 4, packages_purchased: [], gift_cards_purchased: [] } },
  });
  vi.spyOn(console, "error").mockImplementation(() => {});
  const Parent = defineComponent({
    data: () => ({ visible: false, appt: null as any }),
    render() {
      return h(BookingDialog, {
        visible: (this as any).visible,
        "onUpdate:visible": (v: boolean) => ((this as any).visible = v),
        appointment: (this as any).appt,
        services: [{ id: "svc", name: "Massage", duration_minutes: 60, price: 49 }],
        staff,
        allProducts,
        timeOff: [],
        workingHours,
      });
    },
  });
  const wrapper = mountScreen(Parent);
  const parent = wrapper.findComponent(Parent);
  await settle();
  (parent.vm as any).appt = appt;
  (parent.vm as any).visible = true;
  await settle();
  if (toCharge) {
    await click("booking-payment-tab");
    await click("payment-next");
  }
  return server;
};
const payment = (server: any) => server.called("POST", "/api/v1/transactions").map((c: any) => c.body);
const serviceLine = "payment-item-service:0";
const productLine = "payment-item-product:0";

describe("IW1 a way per service and product", () => {
  test("each item is listed with its price, set to the way chosen above", async () => {
    await open(booking());
    expect(seen("payment-items")).toBe(true);
    expect(q(serviceLine)!.textContent).toContain("Massage");
    expect(q(productLine)!.textContent).toContain("Oil (100ml)");
    expect(q(`${serviceLine}-card`)!.getAttribute("aria-pressed")).toBe("true");
    expect(q(`${productLine}-card`)!.getAttribute("aria-pressed")).toBe("true");
    await click("payment-method-cash");
    expect(q(`${serviceLine}-cash`)!.getAttribute("aria-pressed")).toBe("true");
    expect(q(`${productLine}-cash`)!.getAttribute("aria-pressed")).toBe("true");
  });

  test("service by card, product in cash: each way charges its own items, and the ways are sent", async () => {
    const server = await open(booking());
    await click(`${productLine}-cash`);
    expect(seen("payment-add-split")).toBe(false);
    await click("payment-next");
    const amounts = q("payment-item-amounts")!.textContent!.replace(/\s/g, "");
    expect(amounts).toMatch(/Κάρτα.*49/);
    expect(amounts).toMatch(/Μετρητά.*46/);
    await click("payment-submit");
    const [body] = payment(server);
    expect(body).toEqual(expect.objectContaining({ amount: 49, payment_method: "card", amount2: 46, payment_method2: "cash" }));
    expect(body.item_methods).toEqual([
      { kind: "service", item_id: "svc", occurrence: 1, method: "card" },
      { kind: "product", item_id: "pv1", occurrence: 1, method: "cash" },
    ]);
  });
});

describe("IW2 one way for everything", () => {
  test("paying in full sends every item's way, in one payment", async () => {
    const server = await open(booking());
    await click("payment-next");
    await click("payment-submit");
    const [body] = payment(server);
    expect(body).toEqual(expect.objectContaining({ amount: 95, payment_method: "card" }));
    expect(body.amount2).toBeUndefined();
    expect(body.item_methods.map((i: any) => i.method)).toEqual(["card", "card"]);
  });
});

describe("IW3 at most two ways", () => {
  test("a third way is refused before the charge step", async () => {
    await open(booking({ products: [{ product_id: "pv1", quantity: 1, price: 46 }, { product_id: "pv1", quantity: 1, price: 46 }] }));
    await click(`${productLine}-cash`);
    await click("payment-item-product:1-bank-transfer");
    expect(seen("payment-items-ways")).toBe(true);
    expect(pageText()).toContain(el.payment.items.twoWays);
    expect((q("payment-next") as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("IW4 what was paid before", () => {
  test("comes off the items paid the same way first", async () => {
    const server = await open(
      booking({ deposit_amount: 30, payment_status: "partial", paid_by_method: { card: 30 }, products: [{ product_id: "pv1", quantity: 1, price: 20 }] }),
    );
    await click(`${productLine}-cash`);
    await click("payment-next");
    await click("payment-submit");
    const [body] = payment(server);
    expect(body).toEqual(expect.objectContaining({ amount: 19, payment_method: "card", amount2: 20, payment_method2: "cash" }));
  });
});

describe("IW5 no list where it can't apply", () => {
  test("a booking with one item has no list", async () => {
    await open(booking({ products: [] }));
    expect(seen("payment-items")).toBe(false);
  });

  test("a gift card hides the list", async () => {
    await open(booking());
    await click("payment-method-gift-card");
    expect(seen("payment-items")).toBe(false);
  });

  test("a second way added by hand hides the list", async () => {
    await open(booking());
    await click("payment-add-split");
    expect(seen("payment-items")).toBe(false);
  });

  test("a part payment sends no item ways", async () => {
    const server = await open(booking());
    await click("payment-next");
    const input = document.querySelector(".fresha-input-large input") as HTMLInputElement;
    input.value = "50";
    input.dispatchEvent(new Event("input"));
    input.dispatchEvent(new Event("blur"));
    await settle();
    await click("payment-submit");
    const [body] = payment(server);
    expect(body.amount).toBe(50);
    expect(body.item_methods).toBeUndefined();
  });
});

describe("IW6 what's left owed after the payment", () => {
  test("both ways come off: only the older debt stays", async () => {
    await open(booking({ client_outstanding_balance: 38 }), { balance: 38 });
    await click(`${productLine}-cash`);
    await click("payment-next");
    expect(q("payment-remaining")!.textContent!.replace(/\s/g, "")).toMatch(/^(38,00€|€38\.00)$/);
  });
});

describe("IW7 a product paid in cash, with the cash filter on (Ctrl+1)", () => {
  const paid = booking({
    status: "completed",
    payment_status: "paid",
    deposit_amount: 95,
    paid_by_method: { card: 49, cash: 46 },
    services: [{ ...booking().services[0], paid_with: "card", hidden: { cash: 0, card: 49, both: 49 } }],
    products: [{ product_id: "pv1", quantity: 1, price: 46, charged: 46, paid_with: "cash", hidden: { cash: 46, card: 0, both: 46 } }],
  });
  const shownProducts = () =>
    [...document.querySelectorAll('[data-testid="product-row"]')].filter((row) => (row as HTMLElement).style.display !== "none").length;
  const openTab = async (label: string) => {
    ([...document.querySelectorAll("button")].find((b) => b.textContent?.trim() === label) as HTMLElement).click();
    await settle();
  };

  test("is left out of the products tab and the payment tab", async () => {
    await open(paid, { toCharge: false });
    useSettingsStore().hideCashPaid = true;
    await settle();
    await openTab(el.booking.tabs.products);
    expect(shownProducts()).toBe(0);
    await click("booking-payment-tab");
    expect(pageText()).not.toContain("46,00");
    expect(pageText()).toContain("49,00");
  });

  test("shows again when the filter is off", async () => {
    await open(paid, { toCharge: false });
    await openTab(el.booking.tabs.products);
    expect(shownProducts()).toBe(1);
    await click("booking-payment-tab");
    expect(pageText()).toContain("46,00");
  });

  test("the card filter doesn't hide it", async () => {
    await open(paid, { toCharge: false });
    useSettingsStore().hideCardPaid = true;
    await settle();
    await openTab(el.booking.tabs.products);
    expect(shownProducts()).toBe(1);
  });
});
