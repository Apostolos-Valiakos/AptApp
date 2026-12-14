// A reminder under the client of a new booking when their last booking was a
// no-show, so the front desk can ask for prepayment. NS1–NS5 in test-report.html.
import { beforeEach, describe, expect, test, vi } from "vitest";
import { defineComponent, h } from "vue";
import BookingDialog from "../../client/src/components/BookingDialog.vue";
import { clearOfflineData } from "../../client/src/offline/queue";
import { cacheAppointmentsRange } from "../../client/src/offline/localData";
import { fakeServer, mountScreen, saveLogin, settle, type Handler } from "./helpers";

const MONDAY = "2026-11-02";
const staff = [{ id: "st1", name: "Anna", first_name: "Anna", last_name: "K", sort_order: 1, is_active: true, working_hours_enabled: true }];
const clientRow = { id: "c1", first_name: "Eleni", last_name: "P", full_name: "Eleni P", phone: "6900000000" };
const noShow = { id: "old1", status: "no-show", start_time: "2026-10-12T10:00:00", service_names: "Massage 60", total: 40, paid: 0, owed: 0 };
const completed = { ...noShow, id: "old2", status: "completed" };
const newBooking = { start_time: `${MONDAY}T10:00:00`, end_time: `${MONDAY}T11:00:00`, staff_id: "st1", client_id: "c1", first_name: "Eleni", last_name: "P" };
const reminder = () => document.querySelector('[data-testid="no-show-reminder"]');

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${MONDAY}T08:00:00`) });
  fakeServer();
  await clearOfflineData();
});

const openBooking = async (appt: any, routes: Record<string, Handler>) => {
  saveLogin({ id: "u1", role: "frontdesk", shop_id: "s1" });
  const server = fakeServer({ "GET /api/v1/clients": { body: [clientRow] }, ...routes });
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
  (parent.vm as any).appt = appt;
  (parent.vm as any).visible = true;
  await settle();
  return server;
};

describe("NS1 a new booking for a client whose last booking was a no-show", () => {
  test("shows a reminder under the client with that booking's date and services", async () => {
    const server = await openBooking(newBooking, { "GET /api/v1/clients/c1/past-appointments": { body: [noShow] } });
    expect(server.called("GET", "/api/v1/clients/c1/past-appointments").map((c) => c.url)).toContainEqual(
      expect.stringContaining("limit=1"),
    );
    expect(reminder()?.textContent).toContain("δεν εμφανίστηκε");
    expect(reminder()?.textContent).toContain("12/10/2026");
    expect(reminder()?.textContent).toContain("Massage 60");
  });
});

describe("NS2 no reminder when the client's last booking was not a no-show", () => {
  test("a later visit (whatever its status) counts as the last booking", async () => {
    await openBooking(newBooking, { "GET /api/v1/clients/c1/past-appointments": { body: [completed] } });
    expect(reminder()).toBeNull();
  });

  test("nor for a client with no past bookings", async () => {
    await openBooking(newBooking, { "GET /api/v1/clients/c1/past-appointments": { body: [] } });
    expect(reminder()).toBeNull();
  });
});

describe("NS3 only new bookings show it", () => {
  test("opening an existing booking of that client shows no reminder", async () => {
    const existing = {
      id: "a1",
      version: 1,
      status: "confirmed",
      client_id: "c1",
      first_name: "Eleni",
      last_name: "P",
      services: [{ service_id: "svc", staff_id: "st1", start_time: `${MONDAY}T10:00:00`, duration_minutes: 60, price_override: 30 }],
    };
    await openBooking(existing, { "GET /api/v1/clients/c1/past-appointments": { body: [noShow] } });
    expect(reminder()).toBeNull();
  });
});

describe("NS4 never for the shop's walk-in client", () => {
  test("the walk-in picked by default shows no reminder, even after a no-show", async () => {
    const { client_id, first_name, last_name, ...blank } = newBooking;
    await openBooking(blank, {
      "GET /api/v1/clients/walk-in": { body: { id: "w1", first_name: "Walk", last_name: "In", full_name: "Walk In", is_walk_in: true } },
      "GET /api/v1/clients/w1/past-appointments": { body: [{ ...noShow }] },
    });
    expect(reminder()).toBeNull();
  });
});

describe("NS5 without the server, the bookings kept on the device decide", () => {
  test("a cached no-show as the client's last past booking shows the reminder", async () => {
    await cacheAppointmentsRange("2026-10-01T00:00:00", "2026-11-01T00:00:00", [
      { id: "old0", status: "completed", client_id: "c1", services: [{ service_name: "Facial", start_time: "2026-10-05T10:00:00" }] },
      { id: "old1", status: "no-show", client_id: "c1", services: [{ service_name: "Massage 60", start_time: "2026-10-12T10:00:00" }] },
      { id: "other", status: "completed", client_id: "c2", services: [{ service_name: "Facial", start_time: "2026-10-20T10:00:00" }] },
    ]);
    await openBooking(newBooking, { "GET /api/v1/clients/c1/past-appointments": "network-down" });
    expect(reminder()?.textContent).toContain("12/10/2026");
    expect(reminder()?.textContent).toContain("Massage 60");
  });

  test("a cached later visit means no reminder", async () => {
    await cacheAppointmentsRange("2026-10-01T00:00:00", "2026-11-01T00:00:00", [
      { id: "old1", status: "no-show", client_id: "c1", services: [{ service_name: "Massage 60", start_time: "2026-10-12T10:00:00" }] },
      { id: "old2", status: "completed", client_id: "c1", services: [{ service_name: "Facial", start_time: "2026-10-20T10:00:00" }] },
    ]);
    await openBooking(newBooking, { "GET /api/v1/clients/c1/past-appointments": "network-down" });
    expect(reminder()).toBeNull();
  });
});
