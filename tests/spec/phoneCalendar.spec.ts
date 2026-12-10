// The calendar on a phone (design B, docs/mobile/MOBILE_PLAN.md step 3): the
// dark header with the week, the Λίστα / Θεραπευτές / Αίθουσες switch, and
// the list: a therapist's own day (with chips for colleagues), everyone's for
// the front desk, free gaps in working hours, breaks, the time-now line.
// FullCalendar is replaced, as in schedulerView.spec.ts; the list reads the
// same bookings it would get. PH3.1–PH3.8; scrolled down, the header folds
// (PH3.9), the page holds still (PH3.10); the no-staff card (PH3.11).
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { defineComponent, h } from "vue";
import { createPinia, setActivePinia } from "pinia";
import { createRouter, createMemoryHistory } from "vue-router";
import SchedulerView from "../../client/src/views/SchedulerView.vue";
import { clearOfflineData } from "../../client/src/offline/queue";
import { setPhoneColumns } from "../../client/src/views/scheduler/phoneColumns";
import el from "../../client/src/i18n/locales/el";
import { fakeServer, mountScreen, saveLogin, settle, type Handler } from "./helpers";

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

const MONDAY = "2026-11-02";
const staff = [
  { id: "st1", name: "Anna K", sort_order: 1, is_active: true, working_hours_enabled: true },
  { id: "st2", name: "Bella M", sort_order: 2, is_active: true, working_hours_enabled: true },
];
const line = (staffId: string, time: string, minutes = 60) => ({ service_id: "svc", service_name: "Massage", staff_id: staffId, start_time: `${MONDAY}T${time}:00`, duration_minutes: minutes, price_override: 30 });
const booking = (id: string, staffId: string, time: string, extra: Record<string, any> = {}) => ({
  id, version: 1, status: "confirmed", client_id: `c-${id}`, first_name: "Eleni", last_name: id.toUpperCase(), services: [line(staffId, time)], ...extra,
});
const routes = (appointments: any[]): Record<string, Handler> => ({
  "GET /api/v1/staff": { body: staff },
  "GET /api/v1/services": { body: [{ id: "svc", name: "Massage", duration_minutes: 60, price: 30 }] },
  "GET /api/v1/working-hours": {
    body: ["st1", "st2"].map((id) => ({ staff_id: id, day_of_week: 1, start_time: "09:00", end_time: "15:00", effective_from: "2020-01-01" })),
  },
  "GET /api/v1/time-off": { body: [{ id: 7, staff_id: "st1", type: "break", start_date: MONDAY, start_time: "13:00", end_time: "13:30" }] },
  "GET /api/v1/appointments": { body: appointments },
});
const DAY = [
  booking("a1", "st1", "10:00"),
  booking("a2", "st2", "11:00"),
  booking("a3", "st1", "12:00", { payment_status: "paid" }),
  booking("a4", "st1", "14:00", { status: "cancelled" }),
];

const byId = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const all = (id: string) => [...document.querySelectorAll<HTMLElement>(`[data-testid="${id}"]`)];
const open = async (user: Record<string, any>, appointments = DAY, path = "/app/scheduler") => {
  saveLogin({ id: "u1", shop_id: "s1", ...user });
  setActivePinia(createPinia());
  fakeServer(routes(appointments));
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/:rest(.*)*", component: SchedulerView }] });
  await router.push(path);
  const wrapper = mountScreen(defineComponent({ render: () => h(SchedulerView) }), { stubs, router });
  await settle();
  const options = wrapper.findComponent({ name: "FullCalendar" }).props("options") as any;
  await options.datesSet({
    startStr: `${MONDAY}T00:00:00`,
    endStr: "2026-11-03T00:00:00",
    view: { title: "", type: "resourceTimeGridDay", calendar: { getDate: () => new Date(`${MONDAY}T00:00:00`) } },
  });
  await settle();
  return { wrapper, options, router };
};
const click = async (el: HTMLElement | null) => {
  el!.click();
  await settle();
};
const cardTexts = () => all("agenda-card").map((c) => c.querySelector(".ph-ag-who")!.textContent!.replace(/\s+/g, " ").trim());

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${MONDAY}T11:30:00`) });
  // FullCalendar writes a slot's time in local time; the fake does the same.
  const pad = (n: number) => String(n).padStart(2, "0");
  calendarApi.formatIso.mockImplementation((d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:00`);
  vi.stubGlobal("innerWidth", 390);
  localStorage.clear();
  setPhoneColumns(3); // shared on the page: back to the start for each test
  await clearOfflineData();
});
afterEach(() => {
  vi.useRealTimers();
  vi.stubGlobal("innerWidth", 1024);
});

describe("PH3.1 the phone's calendar header", () => {
  test("the day, the week strip and no computer toolbar", async () => {
    await open({ role: "frontdesk" });
    expect(byId("phone-header-title")!.textContent).toBe(el.scheduler.phone.title);
    expect(byId("phone-cal-date")!.textContent).toMatch(/2/);
    expect(all("phone-week")[0].querySelectorAll("button")).toHaveLength(7);
  });

  test("a therapist is greeted by name", async () => {
    await open({ role: "staff", staff_id: "st1" });
    expect(byId("phone-header-title")!.textContent).toBe("Καλημέρα, Anna");
  });
});

describe("PH3.2 which view first, and kept on the device", () => {
  test("a therapist starts on the list; the front desk on the columns", async () => {
    const first = await open({ role: "staff", staff_id: "st1" });
    expect(byId("phone-agenda")).not.toBeNull();
    first.wrapper.unmount();
    await open({ role: "frontdesk" });
    expect(byId("phone-agenda")).toBeNull();
    expect(byId("phone-view-staff")!.getAttribute("aria-pressed")).toBe("true");
  });

  test("the chosen view is kept", async () => {
    await open({ role: "frontdesk" });
    await click(byId("phone-view-list"));
    expect(byId("phone-agenda")).not.toBeNull();
    expect(localStorage.getItem("scheduler.phoneView")).toBe("list");
  });
});

describe("PH3.3 a therapist's own day", () => {
  test("only their bookings, a summary, their break and the free gaps in their hours", async () => {
    await open({ role: "staff", staff_id: "st1" });
    expect(byId("agenda-chip-st1")!.getAttribute("aria-pressed")).toBe("true");
    expect(byId("agenda-chip-st1")!.textContent!.trim()).toBe(el.scheduler.phone.me);
    // Not st2's; the cancelled one is listed (struck through) but not counted.
    expect(cardTexts()).toEqual(["A1 Eleni", "A3 Eleni", "A4 Eleni"]);
    expect(byId("agenda-summary")!.querySelector("b")!.textContent).toBe("2");
    expect(byId("agenda-summary")!.textContent).toContain("09:00–15:00");
    expect(all("agenda-break")).toHaveLength(1);
    // 09–10 free, 11–12 free, 13:30–15 free (14:00 is cancelled, so free).
    expect(all("agenda-gap").map((g) => g.textContent!.replace(/\s+/g, " ").trim())).toEqual([
      "Ελεύθερο 1ω09:00 – 10:00",
      "Ελεύθερο 1ω11:00 – 12:00",
      "Ελεύθερο 1ω 30′13:30 – 15:00",
    ]);
  });

  test("a colleague's chip shows their day; «Όλοι» everyone's", async () => {
    await open({ role: "staff", staff_id: "st1" });
    await click(byId("agenda-chip-st2"));
    expect(cardTexts()).toEqual(["A2 Eleni"]);
    await click(byId("agenda-chip-all"));
    expect(cardTexts()).toEqual(["A1 Eleni", "A2 Eleni", "A3 Eleni", "A4 Eleni"]);
    expect(all("agenda-gap")).toHaveLength(0);
  });

  test("a therapist can't book a gap", async () => {
    const { wrapper } = await open({ role: "staff", staff_id: "st1" });
    await click(all("agenda-gap")[0]);
    expect(wrapper.findComponent({ name: "BookingDialog" }).props("visible")).toBeFalsy();
  });
});

describe("PH3.4 the front desk's list", () => {
  test("everyone's bookings in time order, the paid one marked, the time-now line in place", async () => {
    await open({ role: "frontdesk" });
    await click(byId("phone-view-list"));
    expect(byId("agenda-chip-all")!.getAttribute("aria-pressed")).toBe("true");
    expect(cardTexts()).toEqual(["A1 Eleni", "A2 Eleni", "A3 Eleni", "A4 Eleni"]);
    const rows = [...document.querySelectorAll('[data-testid="agenda-card"], [data-testid="agenda-now"]')].map((r) => r.getAttribute("data-testid"));
    expect(rows).toEqual(["agenda-card", "agenda-card", "agenda-now", "agenda-card", "agenda-card"]); // now: 11:30
    expect(all("agenda-pill").map((p) => p.textContent!.trim())).toContain(el.scheduler.phone.paid);
  });

  test("a card opens its booking (in the sheet, step 5); a gap opens a new booking there for that therapist", async () => {
    const { wrapper } = await open({ role: "frontdesk" });
    await click(byId("phone-view-list"));
    await click(all("agenda-card")[0]);
    expect(byId("booking-sheet")).not.toBeNull();
    await click(byId("booking-sheet-close"));
    const dialog = wrapper.findComponent({ name: "BookingDialog" });
    await click(byId("agenda-chip-st1"));
    await click(all("agenda-gap")[0]);
    expect(dialog.props("appointment")).toMatchObject({ staff_id: "st1", start_time: expect.stringContaining("T09:00") });
  });

  // The + is the tab bar's now (phonePlus.spec.ts): it opens the calendar with ?new=1.
  test("the tab bar's + opens a new booking at the next quarter hour", async () => {
    const { wrapper, router } = await open({ role: "frontdesk" }, DAY, "/app/scheduler?new=1");
    expect(wrapper.findComponent({ name: "BookingDialog" }).props("appointment")).toMatchObject({ start_time: expect.stringContaining("T11:30") });
    expect(router.currentRoute.value.query.new).toBeUndefined();
  });
});

describe("PH3.5 the status filter applies to the list", () => {
  test("«Ακυρωμένα» shows only the cancelled one; «Ενεργά» leaves it out", async () => {
    await open({ role: "frontdesk" });
    await click(byId("phone-view-list"));
    await click(byId("phone-cal-menu"));
    const cancelled = [...document.querySelectorAll<HTMLElement>('[data-testid="phone-cal-menu-sheet"] .ph-seg button')].find((b) => b.textContent!.includes("Ακυρ"));
    await click(cancelled!);
    expect(cardTexts()).toEqual(["A4 Eleni"]);
    const active = [...document.querySelectorAll<HTMLElement>('[data-testid="phone-cal-menu-sheet"] .ph-seg button')].find((b) => b.textContent!.includes("Ενεργ"));
    await click(active!);
    expect(cardTexts()).toEqual(["A1 Eleni", "A2 Eleni", "A3 Eleni"]);
  });
});

describe("PH3.6 an empty day", () => {
  test("says so", async () => {
    await open({ role: "staff", staff_id: "st1" }, []);
    expect(byId("agenda-empty")!.textContent).toBe(el.scheduler.phone.empty);
  });
});

describe("PH3.9 scrolled down, the header folds to give the calendar room", () => {
  // jsdom lays nothing out: a scroll box's sizes are given, then it scrolls.
  const scrollBox = (el: HTMLElement, { height = 500, content = 2000 } = {}) => {
    Object.defineProperty(el, "clientHeight", { value: height, configurable: true });
    Object.defineProperty(el, "scrollHeight", { value: content, configurable: true });
    return async (top: number) => {
      el.scrollTop = top;
      el.dispatchEvent(new Event("scroll")); // doesn't bubble, as in a browser
      await settle();
    };
  };
  const folded = () => byId("phone-header")!.classList.contains("ph-cal-compact");
  const sheetFolded = () => byId("phone-cal-sheet")!.classList.contains("ph-cal-compact");

  test("the list: a slim bar with the date, the week and ⋮; the view switch hides", async () => {
    await open({ role: "frontdesk" });
    await click(byId("phone-view-list"));
    const scroll = scrollBox(document.querySelector<HTMLElement>(".ph-cal-list")!);
    expect(folded()).toBe(false);
    await scroll(300);
    expect(folded()).toBe(true);
    expect(sheetFolded()).toBe(true);
    // Still there in the slim bar: the date (the month), the week and ⋮.
    expect(byId("phone-cal-date")).not.toBeNull();
    expect(all("phone-week")[0].querySelectorAll("button")).toHaveLength(7);
    expect(byId("phone-cal-menu")!.classList.contains("ph-cal-folds")).toBe(false);
    // Folded away: search and the waitlist (and the bell beside them).
    expect(byId("phone-cal-search")!.classList.contains("ph-cal-folds")).toBe(true);
  });

  test("the columns fold the same, their heads down to the names", async () => {
    await open({ role: "frontdesk" });
    const scroll = scrollBox(byId("calendar")!);
    await scroll(300);
    expect(folded()).toBe(true);
    // The column heads lose their avatars and counts through this class.
    expect(byId("phone-grid")!.closest(".ph-cal-compact")).not.toBeNull();
  });

  test("back in full only at the very top, not on scrolling up a little", async () => {
    await open({ role: "frontdesk" });
    await click(byId("phone-view-list"));
    const scroll = scrollBox(document.querySelector<HTMLElement>(".ph-cal-list")!);
    await scroll(400);
    await scroll(120);
    expect(folded()).toBe(true);
    await scroll(0);
    expect(folded()).toBe(false);
    expect(sheetFolded()).toBe(false);
  });

  test("a sideways scroll through the columns changes nothing", async () => {
    await open({ role: "frontdesk" });
    const box = byId("calendar")!;
    const scroll = scrollBox(box);
    await scroll(300);
    box.dispatchEvent(new Event("scroll")); // scrollLeft moved, scrollTop didn't
    await settle();
    expect(folded()).toBe(true);
  });

  test("a day too short to need the room doesn't fold", async () => {
    await open({ role: "frontdesk" });
    await click(byId("phone-view-list"));
    const scroll = scrollBox(document.querySelector<HTMLElement>(".ph-cal-list")!, { height: 500, content: 700 });
    await scroll(150);
    expect(folded()).toBe(false);
  });
});

describe("PH3.10 the page itself doesn't scroll under the calendar", () => {
  test("held in place while the calendar is open, free again after", async () => {
    const { wrapper } = await open({ role: "frontdesk" });
    expect(document.documentElement.classList.contains("ph-cal-lock")).toBe(true);
    wrapper.unmount();
    expect(document.documentElement.classList.contains("ph-cal-lock")).toBe(false);
  });
});

describe("PH3.11 «Δεν υπάρχει προσωπικό» only when there's no staff", () => {
  test("not under the calendar when there is staff", async () => {
    await open({ role: "frontdesk" });
    expect(byId("calendar")).not.toBeNull();
    expect(document.body.textContent).not.toContain(el.scheduler.noStaff.title);
  });

  test("in place of the calendar when there's none", async () => {
    saveLogin({ id: "u1", shop_id: "s1", role: "frontdesk" });
    setActivePinia(createPinia());
    fakeServer({ ...routes([]), "GET /api/v1/staff": { body: [] } });
    mountScreen(SchedulerView, { stubs });
    for (let i = 0; i < 3; i++) await settle();
    expect(byId("calendar")).toBeNull();
    expect(document.body.textContent).toContain(el.scheduler.noStaff.title);
  });
});

describe("PH3.7 a computer keeps its calendar", () => {
  test("no phone header, switch or list at 1024px", async () => {
    vi.stubGlobal("innerWidth", 1024);
    await open({ role: "frontdesk" });
    expect(byId("phone-header")).toBeNull();
    expect(byId("phone-view")).toBeNull();
    expect(byId("phone-agenda")).toBeNull();
  });
});

// Step 4: the columns on a phone.
const lastOption = (name: string) => {
  const calls = calendarApi.setOption.mock.calls.filter((c: any[]) => c[0] === name);
  return calls[calls.length - 1]?.[1];
};

describe("PH4.1 how many columns across", () => {
  test("3 at first; − / + in the menu change it (3–8), set each column's width and are kept", async () => {
    await open({ role: "frontdesk" });
    expect(byId("phone-grid")!.classList.contains("ph-cols-3")).toBe(true);
    await click(byId("phone-cal-menu"));
    expect(byId("columns-count")!.textContent).toBe("3");
    expect((byId("columns-fewer") as HTMLButtonElement).disabled).toBe(true);
    await click(byId("columns-more"));
    await click(byId("columns-more"));
    expect(byId("columns-count")!.textContent).toBe("5");
    expect(lastOption("dayMinWidth")).toBe(Math.floor((390 - 44) / 5));
    expect(byId("phone-grid")!.classList.contains("ph-cols-5")).toBe(true);
    expect(localStorage.getItem("scheduler.phoneColumns")).toBe("5");
  });

  test("a sideways pinch inward shows more columns", async () => {
    await open({ role: "frontdesk" });
    const grid = byId("phone-grid")!;
    const touches = (a: number, b: number) => [{ clientX: a, clientY: 300 }, { clientX: b, clientY: 300 }];
    const fire = (type: string, list: any[]) => {
      const e = new Event(type) as any;
      e.touches = list;
      grid.dispatchEvent(e);
    };
    fire("touchstart", touches(50, 350));
    fire("touchmove", touches(125, 275));
    fire("touchend", []);
    await settle();
    expect(grid.classList.contains("ph-cols-6")).toBe(true);
  });
});

describe("PH4.2 the column heads", () => {
  const head = (options: any, id: string, title: string) =>
    options.resourceLabelContent({ resource: { id, title, extendedProps: {} } }).html as string;
  test("a coloured round with the initials, the first name and the day's bookings; «Εσύ» on your own", async () => {
    const { options } = await open({ role: "staff", staff_id: "st1" });
    const own = head(options, "st1", "Anna K");
    expect(own).toContain(">AK<");
    expect(own).toContain(el.scheduler.phone.you);
    expect(own).toMatch(/ph-col-count">2</); // a1, a3 (the cancelled a4 doesn't count)
    const other = head(options, "st2", "Bella M");
    expect(other).toContain(">Bella<");
    expect(other).not.toContain(el.scheduler.phone.you);
  });
});

describe("PH4.3 what may move on a phone's grid", () => {
  test("a therapist still can't move a card", async () => {
    const { options } = await open({ role: "staff", staff_id: "st1" });
    const revert = vi.fn();
    await options.eventDrop({ event: { extendedProps: {} }, revert });
    expect(revert).toHaveBeenCalled();
  });

  // Changed (Dec 2026, the paid lock): a paid booking keeps its services and
  // prices, but front desk may move it (time, staff), as on a computer.
  test("the front desk can move a paid booking too", async () => {
    await open({ role: "frontdesk" });
    const events = lastOption("events") as any[];
    expect(events.find((e) => e.extendedProps?.appointmentId === "a3")!.startEditable).toBeUndefined();
    expect(events.find((e) => e.extendedProps?.appointmentId === "a1")!.startEditable).toBeUndefined();
  });
});

// Step 5: a booking tapped on a phone opens in a sheet.
const withMoney = (extra: Record<string, any> = {}) =>
  booking("a5", "st1", "16:00", {
    client_phone: "6940000000",
    booking_notes: "Πίεση μέτρια",
    current_appt_total: 50,
    deposit_amount: 20,
    services: [{ ...line("st1", "16:00", 90), service_name: "LASER", variation_name: "2Η ΣΥΝΕΔΡΙΑ", staff_name: "Anna K", room_name: "Αίθουσα 1", charged: 50 }],
    ...extra,
  });
const tapFirstCard = async () => {
  await click(byId("phone-view-list"));
  await click(all("agenda-card")[0]);
};

describe("PH5.1 the front desk's booking sheet", () => {
  test("the service, the client with a call button, each line, the money and the notes", async () => {
    await open({ role: "frontdesk" }, [withMoney()]);
    await tapFirstCard();
    expect(byId("booking-sheet-title")!.textContent).toContain("LASER");
    expect(byId("booking-sheet-phone")!.textContent).toBe("6940000000");
    expect(byId("booking-sheet-call")!.getAttribute("href")).toBe("tel:6940000000");
    const lineText = byId("booking-sheet-line")!.textContent!.replace(/\s+/g, " ");
    expect(lineText).toContain("2Η ΣΥΝΕΔΡΙΑ");
    expect(lineText).toContain("Anna K");
    expect(lineText).toContain("Αίθουσα 1");
    expect(lineText).toContain("16:00 · 90′");
    expect(byId("booking-sheet-money")!.textContent).toContain("50,00");
    expect(byId("booking-sheet-money")!.textContent).toContain("20,00");
    expect(byId("booking-sheet-notes")!.textContent).toBe("Πίεση μέτρια");
  });

  test("«Αλλαγή» opens the booking dialog; «Πληρωμή» opens it on the payment tab", async () => {
    const { wrapper } = await open({ role: "frontdesk" }, [withMoney()]);
    await tapFirstCard();
    await click(byId("booking-sheet-edit"));
    const dialog = wrapper.findComponent({ name: "BookingDialog" });
    expect(dialog.props("visible")).toBe(true);
    expect(dialog.props("appointment").id).toBe("a5");
    expect(byId("booking-sheet")).toBeNull();
    dialog.vm.$emit("update:visible", false);
    await settle();
    await click(all("agenda-card")[0]);
    await click(byId("booking-sheet-pay"));
    expect(dialog.props("appointment")).toMatchObject({ id: "a5", _openTab: "Payment" });
  });

  test("a paid booking says it's locked and has no «Πληρωμή»", async () => {
    await open({ role: "frontdesk" }, [withMoney({ payment_status: "paid", deposit_amount: 50 })]);
    await tapFirstCard();
    expect(byId("booking-sheet-locked")).not.toBeNull();
    expect(byId("booking-sheet-pay")).toBeNull();
    expect(byId("booking-sheet-edit")).not.toBeNull();
  });
});

describe("PH5.2 a therapist's booking sheet", () => {
  test("no phone and no money; they can open the details, not change or take payment", async () => {
    const { wrapper } = await open({ role: "staff", staff_id: "st1" }, [withMoney()]);
    await click(all("agenda-card")[0]);
    expect(byId("booking-sheet")).not.toBeNull();
    expect(byId("booking-sheet-phone")).toBeNull();
    expect(byId("booking-sheet-call")).toBeNull();
    expect(byId("booking-sheet-money")).toBeNull();
    expect(byId("booking-sheet-edit")).toBeNull();
    expect(byId("booking-sheet-pay")).toBeNull();
    await click(byId("booking-sheet-details"));
    expect(wrapper.findComponent({ name: "BookingDialog" }).props("visible")).toBe(true);
  });
});

describe("PH5.3 the money follows the cash filter (Ctrl+1)", () => {
  test("cash hidden: the sheet leaves out what was paid in cash", async () => {
    const { useSettingsStore } = await import("../../client/src/stores/settings");
    const hidden = withMoney();
    hidden.services[0].hidden = { cash: 20, card: 0, both: 0 };
    await open({ role: "frontdesk" }, [hidden]);
    useSettingsStore().setHideCashPaid(true);
    await settle();
    await tapFirstCard();
    expect(byId("booking-sheet-money")!.textContent).toContain("30,00");
    expect(byId("booking-sheet-money")!.textContent).not.toContain("50,00");
    useSettingsStore().setHideCashPaid(false);
  });
});

describe("PH5.4 the columns open the sheet too", () => {
  test("a card tapped on the grid", async () => {
    const { options } = await open({ role: "frontdesk" }, [withMoney()]);
    const event = (lastOption("events") as any[]).find((e) => e.extendedProps?.appointmentId === "a5");
    options.eventClick({ event: { ...event, start: new Date(event.start), end: new Date(event.end) } });
    await settle();
    expect(byId("booking-sheet")).not.toBeNull();
  });
});
