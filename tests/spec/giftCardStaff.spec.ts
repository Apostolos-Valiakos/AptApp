// A gift card sold at the till is booked on the staff member named
// Δωροκάρτες: every line on it lasts 10 minutes. The server saves that
// whatever is sent (tests/server/payments.test.mjs); the booking form shows
// it and doesn't let it change. GC1–GC3.
import { beforeEach, describe, expect, test } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import { defineComponent, h, ref } from "vue";
import BookingServices from "../../client/src/components/booking/bookingServices.vue";
import { GIFT_CARD_MINUTES, isGiftCardStaff, isGiftCardStaffName } from "../../client/src/utils/giftCardStaff";
import { fakeServer, mountScreen, saveLogin, settle } from "./helpers";

const staff = [
  { id: "anna", name: "Anna", is_active: true },
  { id: "gift", name: "ΔΩΡΟΚΑΡΤΕΣ", is_active: true },
];

describe("GC1 which staff member is the gift cards'", () => {
  test.each([
    ["ΔΩΡΟΚΑΡΤΕΣ", true],
    ["Δωροκάρτες", true],
    ["ΔΩΡΟΚΑΡΤΑ", true],
    [" δωροκάρτα ", true],
    ["Δωροκάρτες VIP", false],
    ["Anna", false],
    ["", false],
  ])("%s → %s", (name, expected) => {
    expect(isGiftCardStaffName(name)).toBe(expected);
  });
  test("by id among the shop's staff", () => {
    expect(isGiftCardStaff("gift", staff)).toBe(true);
    expect(isGiftCardStaff("anna", staff)).toBe(false);
    expect(isGiftCardStaff(null, staff)).toBe(false);
  });
});

describe("GC2 the booking form", () => {
  beforeEach(() => {
    saveLogin({ id: "u1", role: "frontdesk", shop_id: "s1" });
    setActivePinia(createPinia());
    fakeServer({ "GET /api/v1/rooms": { body: [] } });
  });
  const open = async (row: any) => {
    const rows = ref([{ service_id: "svc", start_time: new Date("2026-11-02T10:00:00"), duration_override: 60, price_override: 30, ...row }]);
    const Host = defineComponent({
      render: () =>
        h(BookingServices, {
          modelValue: rows.value,
          "onUpdate:modelValue": (v: any[]) => (rows.value = v),
          services: [{ id: "svc", name: "Massage", duration_minutes: 60, price: 30 }],
          staff,
        }),
    });
    const wrapper = mountScreen(Host);
    await settle();
    return { wrapper, rows };
  };
  const durationInput = () => document.querySelector<HTMLInputElement>('[data-testid="service-duration"] input')!;

  test("a line on Δωροκάρτες: the length can't be changed", async () => {
    await open({ staff_id: "gift", duration_override: GIFT_CARD_MINUTES });
    expect(durationInput().disabled).toBe(true);
  });

  test("on anyone else it can", async () => {
    await open({ staff_id: "anna" });
    expect(durationInput().disabled).toBe(false);
  });

  test("moving a line onto Δωροκάρτες makes it 10 minutes", async () => {
    const { wrapper, rows } = await open({ staff_id: "anna" });
    const select = wrapper.findAllComponents({ name: "Select" }).find((c) => c.attributes("data-testid") === "service-staff")!;
    rows.value[0].staff_id = "gift";
    select.vm.$emit("update:modelValue", "gift");
    await settle();
    expect(rows.value[0].duration_override).toBe(GIFT_CARD_MINUTES);
    expect(durationInput().disabled).toBe(true);
  });
});
