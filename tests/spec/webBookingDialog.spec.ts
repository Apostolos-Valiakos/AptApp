// WD4 (docs/redesign/WEB_REDESIGN_PLAN.md step 4): the booking dialog in the
// new computer design. Today's title and delete button stay; «Πληρωμή» says
// what's left to pay and is the filled button until the booking is paid; a
// total card under the services and a «what's left» card beside the client,
// both from the dialog's own totals (with what Ctrl+1 hides taken off), for
// those who see prices; credit the client holds is shown beside the
// remainder and leaves only the rest to collect. Every field of a service stays, its note included.
// «Κλασική» and phones are unchanged.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { defineComponent, h } from "vue";
import BookingDialog from "../../client/src/components/BookingDialog.vue";
import { clearOfflineData } from "../../client/src/offline/queue";
import { WEB_DESIGN_CLASS, useThemeStore } from "../../client/src/stores/themes";
import { useSettingsStore } from "../../client/src/stores/settings";
import el from "../../client/src/i18n/locales/el";
import { fakeServer, mountScreen, saveLogin, settle, type Handler } from "./helpers";

const MONDAY = "2026-11-02";
const staff = [{ id: "st1", name: "Anna", first_name: "Anna", last_name: "K", sort_order: 1, is_active: true, working_hours_enabled: true }];
const appointment = (extra: any = {}) => ({
  id: "a1",
  version: 2,
  status: "confirmed",
  start_time: `${MONDAY}T10:00:00`,
  client_id: "c1",
  first_name: "Eleni",
  last_name: "P",
  deposit_amount: 10,
  services: [
    { service_id: "svc", staff_id: "st1", start_time: `${MONDAY}T10:00:00`, duration_minutes: 60, price: 30, charged: 30, notes: "Πίεση στον ώμο" },
  ],
  ...extra,
});
const clientRow = { id: "c1", first_name: "Eleni", last_name: "P", full_name: "Eleni P", phone: "6900000000", email: "e@example.invalid" };
const routes: Record<string, Handler> = {
  "GET /api/v1/clients": { body: [clientRow] },
  "GET /api/v1/clients/c1/past-appointments": { body: [] },
};

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${MONDAY}T08:00:00`) });
  vi.stubGlobal("innerWidth", 1440);
  fakeServer();
  await clearOfflineData();
});
afterEach(() => {
  document.documentElement.classList.remove(WEB_DESIGN_CLASS);
  useSettingsStore().setHideCashPaid(false);
  vi.useRealTimers();
});

const openBooking = async (role: string, design: "new" | "classic", appt: any = appointment()) => {
  saveLogin({ id: "u1", role, shop_id: "s1" });
  const balance = Number(appt.client_outstanding_balance || 0);
  fakeServer({ ...routes, "GET /api/v1/clients/c1/balance": { body: { balance } } });
  vi.spyOn(console, "error").mockImplementation(() => {});
  const Parent = defineComponent({
    data: () => ({ visible: false, appt: null as any }),
    render() {
      return h(BookingDialog, {
        visible: (this as any).visible,
        "onUpdate:visible": (v: boolean) => ((this as any).visible = v),
        appointment: (this as any).appt,
        services: [{ id: "svc", name: "Massage", duration_minutes: 60, price: 30 }],
        staff,
        allProducts: [],
        timeOff: [],
        workingHours: [],
      });
    },
  });
  const wrapper = mountScreen(Parent);
  useThemeStore().applyDesign(design);
  const parent = wrapper.findComponent(Parent);
  await settle();
  (parent.vm as any).appt = appt;
  (parent.vm as any).visible = true;
  await settle();
  return { parent };
};
const $ = (sel: string) => document.querySelector<HTMLElement>(sel);
const text = (sel: string) => $(sel)?.textContent?.replace(/\s+/g, " ").trim();
const isOutlined = (sel: string) => $(sel)!.className.includes("p-button-outlined");

describe("WD4 the booking dialog in the new design", () => {
  test("today's title stays; the total card shows the total, what was paid and what's left", async () => {
    await openBooking("frontdesk", "new");
    expect(text("[data-w=dlg-title]")).toBe(el.booking.editAppointment);
    expect(text("[data-testid=booking-total]")).toContain("30,00");
    expect(text("[data-testid=booking-paid]")).toContain("10,00");
    expect(text("[data-testid=booking-remaining]")).toContain("20,00");
    expect(text("[data-testid=sidebar-booking-remaining]")).toContain("20,00");
  });

  test("«Πληρωμή» says what's left and is the filled button; Save is outlined", async () => {
    await openBooking("frontdesk", "new");
    expect(text("[data-testid=booking-payment-tab]")).toBe(`${el.booking.tabs.payment} 20,00 €`);
    expect(isOutlined("[data-testid=booking-payment-tab]")).toBe(false);
    expect(isOutlined("[data-testid=booking-save]")).toBe(true);
  });

  test("once paid: «Πληρωμή» without an amount and outlined, Save filled", async () => {
    await openBooking("frontdesk", "new", appointment({ deposit_amount: 30, payment_status: "paid" }));
    expect(text("[data-testid=booking-payment-tab]")).toBe(el.booking.tabs.payment);
    expect(isOutlined("[data-testid=booking-payment-tab]")).toBe(true);
    expect(isOutlined("[data-testid=booking-save]")).toBe(false);
    expect(text("[data-testid=sidebar-booking-remaining]")).toContain("0,00");
  });

  test("what Ctrl+1 hides comes off the total and the paid amount, as on the payment tab", async () => {
    const appt = appointment({
      deposit_amount: 30,
      services: [
        { service_id: "svc", staff_id: "st1", start_time: `${MONDAY}T10:00:00`, duration_minutes: 60, price: 30, charged: 30, hidden: { cash: 10, card: 0, both: 10 } },
      ],
    });
    saveLogin({ id: "u1", role: "admin", shop_id: "s1" });
    await openBooking("admin", "new", appt);
    useSettingsStore().setHideCashPaid(true);
    await settle();
    expect(text("[data-testid=booking-total]")).toContain("20,00");
    expect(text("[data-testid=booking-paid]")).toContain("20,00");
    expect(text("[data-testid=booking-remaining]")).toContain("0,00");
  });

  test("credit the client holds: the cards still show this booking's remainder, with what the credit covers", async () => {
    await openBooking("frontdesk", "new", appointment({ client_outstanding_balance: -15 }));
    expect(text("[data-testid=sidebar-booking-remaining]")).toContain("20,00");
    expect(text("[data-testid=sidebar-booking-credit]")).toBe(el.bookingSidebar.coveredByCredit.replace("{amount}", "15,00 €"));
    expect(text("[data-testid=booking-credit]")).toContain("15,00");
    // Only what the credit doesn't cover is left to collect.
    expect(text("[data-testid=booking-payment-tab]")).toBe(`${el.booking.tabs.payment} 5,00 €`);
    expect(isOutlined("[data-testid=booking-payment-tab]")).toBe(false);
  });

  test("credit covering all of it: «Πληρωμή» outlined without an amount", async () => {
    await openBooking("frontdesk", "new", appointment({ client_outstanding_balance: -50 }));
    expect(text("[data-testid=sidebar-booking-remaining]")).toContain("20,00");
    expect(text("[data-testid=sidebar-booking-credit]")).toContain("20,00");
    expect($("[data-testid=sidebar-booking-remaining]")!.className).toContain("w-remaining-clear");
    expect(text("[data-testid=booking-payment-tab]")).toBe(el.booking.tabs.payment);
    expect(isOutlined("[data-testid=booking-payment-tab]")).toBe(true);
    expect(isOutlined("[data-testid=booking-save]")).toBe(false);
  });

  test("the client panel: a compact row with name and phone", async () => {
    await openBooking("frontdesk", "new");
    expect(text("[data-testid=sidebar-client-row]")).toContain("Eleni P");
    expect(text("[data-testid=sidebar-client-row]")).toContain("6900000000");
  });

  test("every field of a service stays, its note included, and delete is where it was", async () => {
    await openBooking("frontdesk", "new");
    const card = $("[data-w=svc-card]")!;
    expect(card.querySelector<HTMLTextAreaElement>("textarea")?.value).toBe("Πίεση στον ώμο");
    expect(card.textContent).toContain(el.bookingServices.notes);
    expect($(".booking-footer [data-testid=booking-delete]")).not.toBeNull();
  });
});

describe("WD4 unchanged where the new design doesn't apply", () => {
  test("«Κλασική»: no total card, green «Πληρωμή» without an amount, the large client header", async () => {
    await openBooking("frontdesk", "classic");
    expect($("[data-testid=booking-total-card]")).toBeNull();
    expect($("[data-testid=sidebar-booking-remaining]")).toBeNull();
    expect($("[data-testid=sidebar-client-row]")).toBeNull();
    expect(text("[data-testid=booking-payment-tab]")).toBe(el.booking.tabs.payment);
    expect($("[data-testid=booking-payment-tab]")!.className).toContain("p-button-success");
  });

  test("phones keep their own dialog, whatever the user chose", async () => {
    vi.stubGlobal("innerWidth", 390);
    await openBooking("frontdesk", "new");
    expect($("[data-testid=booking-total-card]")).toBeNull();
  });
});
