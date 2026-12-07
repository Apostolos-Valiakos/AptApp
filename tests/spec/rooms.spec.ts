// Rooms (docs/rooms/ROOMS_PLAN.md). RM1: admins keep the shop's rooms in
// Settings: name, how many people at once, colour, order, on or off; a room a
// booking used can't be deleted, only turned off.
import { describe, expect, test } from "vitest";
import RoomsCard from "../../client/src/views/settings/RoomsCard.vue";
import el from "../../client/src/i18n/locales/el";
import { answerConfirm, fakeServer, mountScreen, saveLogin, settle } from "./helpers";

const rooms = [
  { id: "r1", name: "Δωμάτιο 1", capacity: 1, sort_order: 0, is_active: true, color: "#aa8844", used: true },
  { id: "r2", name: "Διπλό", capacity: 2, sort_order: 1, is_active: true, color: null, used: false },
  { id: "r3", name: "Παλιό", capacity: 1, sort_order: 2, is_active: false, color: null, used: true },
];
const byTestId = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const all = (id: string) => [...document.querySelectorAll<HTMLElement>(`[data-testid="${id}"]`)];
const type = async (input: HTMLInputElement, value: string) => {
  input.value = value;
  input.dispatchEvent(new Event("input"));
  await settle();
};

const open = async () => {
  saveLogin({ id: "u1", role: "admin", shop_id: "s1" });
  const server = fakeServer({
    "GET /api/v1/rooms": { body: rooms },
    "POST /api/v1/rooms": { status: 201, body: { id: "r4", name: "Νέο", capacity: 3, sort_order: 3, is_active: true, color: null, used: false } },
    "PUT /api/v1/rooms/r1": { body: { ...rooms[0], is_active: false } },
    "DELETE /api/v1/rooms/r2": { body: { success: true } },
  });
  mountScreen(RoomsCard);
  await settle();
  return server;
};

describe("RM1 the shop's rooms in Settings", () => {
  test("listed with how many people each takes; an inactive one says so", async () => {
    await open();
    const rows = all("room-row").map((r) => r.textContent!);
    expect(rows).toHaveLength(3);
    expect(rows[0]).toContain("Δωμάτιο 1");
    expect(rows[1]).toContain(el.profile.rooms.capacity.split(" | ")[1].replace("{n}", "2"));
    expect(rows[2]).toContain(el.profile.rooms.inactive);
  });

  test("a new room is sent with its name and people", async () => {
    const server = await open();
    byTestId("room-add")!.click();
    await settle();
    await type(document.querySelector<HTMLInputElement>('[data-testid="room-name"]')!, "  Νέο ");
    document.querySelector<HTMLFormElement>('[data-testid="room-form"]')!.dispatchEvent(new Event("submit"));
    await settle();
    expect(server.called("POST", "/api/v1/rooms")[0].body).toMatchObject({ name: "Νέο", capacity: 1, color: null });
  });

  test("only a room no booking used can be deleted; a used one can be turned off", async () => {
    const server = await open();
    const rows = all("room-row");
    expect(rows[0].querySelector('[data-testid="room-delete"]')).toBeNull();
    expect(rows[2].querySelector('[data-testid="room-delete"]')).toBeNull();
    rows[1].querySelector<HTMLElement>('[data-testid="room-delete"]')!.click();
    await settle();
    expect(server.called("DELETE", "/api/v1/rooms/r2")).toHaveLength(1);

    rows[0].querySelector<HTMLElement>('[data-testid="room-edit"]')!.click();
    await settle();
    byTestId("room-active")!.querySelector<HTMLInputElement>("input")!.click();
    await settle();
    document.querySelector<HTMLFormElement>('[data-testid="room-form"]')!.dispatchEvent(new Event("submit"));
    await settle();
    expect(server.called("PUT", "/api/v1/rooms/r1")[0].body).toMatchObject({ name: "Δωμάτιο 1", is_active: false, color: "#aa8844" });
  });
});

// RM2: in the booking dialog, each service line has a Room: any active room
// (a room is always available while it's on; nothing counts who's in it), the
// first one filled in for a new line, none for the sauna / hammam (still staff
// members with places of their own).
import { beforeEach as beforeEachRm2, vi } from "vitest";
import { defineComponent, h } from "vue";
import BookingDialog from "../../client/src/components/BookingDialog.vue";
import { clearOfflineData } from "../../client/src/offline/queue";

const MONDAY = "2026-11-02";
const shopRooms = [
  { id: "r1", name: "Μονό", capacity: 1, sort_order: 0, is_active: true, color: null, used: true },
  { id: "r2", name: "Διπλό", capacity: 2, sort_order: 1, is_active: true, color: null, used: false },
  { id: "r9", name: "Κλειστό", capacity: 4, sort_order: 2, is_active: false, color: null, used: true },
];
const staff = [
  { id: "st1", name: "Anna", first_name: "Anna", last_name: "K", sort_order: 1, is_active: true, working_hours_enabled: true },
  { id: "sauna", name: "ΣΑΟΥΝΑ", first_name: "ΣΑΟΥΝΑ", last_name: "", sort_order: 2, is_active: true, working_hours_enabled: false, capacity: 5 },
];

beforeEachRm2(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${MONDAY}T08:00:00`) });
  await clearOfflineData();
});

const openDialog = async (appt: any) => {
  saveLogin({ id: "u1", role: "admin", shop_id: "s1" });
  const server = fakeServer({
    "GET /api/v1/rooms": { body: shopRooms },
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
  (parent.vm as any).appt = appt;
  (parent.vm as any).visible = true;
  await settle();
  await settle();
  return server;
};
const existing = (services: any[]) => ({
  id: "a1", version: 2, status: "confirmed", payment_status: "unpaid", client_id: "c1", first_name: "Eleni", last_name: "P", services,
});
const roomSelect = () => byTestId("service-room-select");
const shownRoom = () => roomSelect()!.textContent!.trim();
const openRooms = async () => {
  roomSelect()!.click();
  await settle();
  return [...document.querySelectorAll<HTMLElement>(".p-select-option")];
};

describe("RM2 the room of each line in the booking dialog", () => {
  test("a new line gets the first active room; every active room can be picked, with how many people it takes", async () => {
    await openDialog({ start_time: `${MONDAY}T10:00:00`, staff_id: "st1", service_id: "svc" });
    expect(shownRoom()).toContain("Μονό");
    const options = (await openRooms()).map((o) => o.textContent!.trim());
    expect(options[0]).toContain(el.bookingServices.noRoom);
    expect(options[1]).toContain("Μονό");
    expect(options[2]).toContain("Διπλό");
    expect(options[2]).toContain(el.bookingServices.roomPeople.split(" | ")[1].replace("{n}", "2"));
    expect(options.some((o) => o.includes("Κλειστό"))).toBe(false); // turned off by an admin
    expect(document.querySelectorAll('.p-select-option[aria-disabled="true"]')).toHaveLength(0); // never "full"
  });

  test("an existing booking's line keeps its room (none here) until staff choose; a choice is saved", async () => {
    const server = await openDialog(existing([{ service_id: "svc", staff_id: "st1", start_time: `${MONDAY}T12:00:00`, duration_minutes: 60, price_override: 30, room_id: null }]));
    expect(shownRoom()).toContain(el.bookingServices.noRoom);
    const options = await openRooms();
    options.find((o) => o.textContent!.includes("Διπλό"))!.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    await settle();
    expect(shownRoom()).toContain("Διπλό");
    byTestId("booking-save")!.click();
    await settle();
    // A room change is listed with the booking's other changes before saving.
    expect(document.querySelector(".p-confirmdialog")!.textContent).toContain(`${el.booking.changeConfirm.room}: ${el.booking.changeConfirm.noRoom} → Διπλό`);
    await answerConfirm(true);
    await settle();
    expect(server.called("PUT", "/api/v1/appointments/a1")[0].body.services[0].room_id).toBe("r2");
  });

  test("a line in a room that was turned off keeps it", async () => {
    await openDialog(existing([{ service_id: "svc", staff_id: "st1", start_time: `${MONDAY}T12:00:00`, duration_minutes: 60, price_override: 30, room_id: "r9" }]));
    expect(shownRoom()).toContain("Κλειστό");
  });

  test("a new booking opened from a room's column (the calendar's Rooms view) starts in that room, or none", async () => {
    await openDialog({ start_time: `${MONDAY}T10:00:00`, staff_id: null, service_id: "svc", room_id: "r2" });
    expect(shownRoom()).toContain("Διπλό");
  });

  test("the sauna's lines have no room", async () => {
    await openDialog({ start_time: `${MONDAY}T10:00:00`, staff_id: "sauna", service_id: "svc" });
    expect(roomSelect()).toBeNull();
  });
});
