// A booking paid in full is locked in the booking dialog: its details (client,
// services, staff, time, status, products) can't change, its notes can. An
// admin or super admin can unlock it; front desk can't. The server refuses the
// rest too (tests/server/payments.test.mjs). PL1–PL3.
import { beforeEach, describe, expect, test, vi } from "vitest";
import { defineComponent, h } from "vue";
import BookingDialog from "../../client/src/components/BookingDialog.vue";
import { clearOfflineData } from "../../client/src/offline/queue";
import el from "../../client/src/i18n/locales/el";
import { fakeServer, mountScreen, saveLogin, settle } from "./helpers";

const MONDAY = "2026-11-02";
const staff = [{ id: "st1", name: "Anna", first_name: "Anna", last_name: "K", sort_order: 1, is_active: true, working_hours_enabled: true }];
const appointment = (payment_status: string) => ({
  id: "a1",
  version: 2,
  status: payment_status === "paid" ? "completed" : "confirmed",
  payment_status,
  deposit_amount: payment_status === "paid" ? 30 : payment_status === "partial" ? 10 : 0,
  client_id: "c1",
  first_name: "Eleni",
  last_name: "P",
  services: [{ service_id: "svc", staff_id: "st1", start_time: `${MONDAY}T10:00:00`, duration_minutes: 60, price_override: 30 }],
});

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${MONDAY}T12:00:00`) });
  await clearOfflineData();
});

const openBooking = async (role: string, payment_status: string) => {
  saveLogin({ id: "u1", role, shop_id: "s1" });
  fakeServer({
    "GET /api/v1/clients": { body: [{ id: "c1", first_name: "Eleni", last_name: "P", full_name: "Eleni P", phone: "6900000000" }] },
    "GET /api/v1/clients/c1/past-appointments": { body: [] },
    "PUT /api/v1/appointments/a1": { body: { id: "a1", version: 3 } },
  });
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
  const parent = wrapper.findComponent(Parent);
  await settle();
  (parent.vm as any).appt = appointment(payment_status);
  (parent.vm as any).visible = true;
  await settle();
};
const byTestId = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
// jsdom has no inert property, so Vue writes inert="false" as an attribute where a browser sets the property: that one isn't locked.
const locked = (node: Element | null) => !!node?.closest('[inert]:not([inert="false"])');
const serviceRow = () => byTestId("service-row")!;
// The row's own fields (service, staff, time, length, price): everything but its note.
const rowFields = () => serviceRow().querySelector('[inert]:not([inert="false"])');

describe("PL1 a booking paid in full: the details are locked, the notes aren't", () => {
  test("front desk: the service row, the client and the status are locked; the row's note isn't; no way to unlock", async () => {
    await openBooking("frontdesk", "paid");
    expect(byTestId("paid-lock")!.textContent).toContain(el.booking.paidLock.banner);
    expect(rowFields()).not.toBeNull();
    expect(locked(byTestId("service-notes"))).toBe(false);
    expect(locked(byTestId("booking-client-clear"))).toBe(true);
    expect(byTestId("paid-unlock")).toBeNull();
    expect(byTestId("booking-save")).not.toBeNull();
  });
});

describe("PL2 an admin can unlock it", () => {
  test("the details open after Unlock", async () => {
    await openBooking("admin", "paid");
    expect(rowFields()).not.toBeNull();
    byTestId("paid-unlock")!.click();
    await settle();
    expect(rowFields()).toBeNull();
    expect(locked(byTestId("booking-client-clear"))).toBe(false);
    expect(byTestId("paid-lock")!.textContent).toContain(el.booking.paidLock.unlocked);
  });
});

describe("PL3 not paid in full: nothing is locked", () => {
  test("a part-paid booking opens as usual", async () => {
    await openBooking("frontdesk", "partial");
    expect(byTestId("paid-lock")).toBeNull();
    expect(rowFields()).toBeNull();
    expect(locked(byTestId("booking-client-clear"))).toBe(false);
  });
});
