// Wherever a client's past visits are listed, the variation picked for a
// service shows on its own line under the services (it was cut off when added
// to the end of a long service name). HVS1–HVS3.
import { beforeEach, describe, expect, test, vi } from "vitest";
import { defineComponent, h } from "vue";
import BookingDialog from "../../client/src/components/BookingDialog.vue";
import ClientQuickProfileDialog from "../../client/src/components/ClientQuickProfileDialog.vue";
import ClientProfileDialog from "../../client/src/components/ClientProfileDialog.vue";
import { clearOfflineData } from "../../client/src/offline/queue";
import { fakeServer, mountScreen, saveLogin, settle } from "./helpers";

const MONDAY = "2026-11-02";
const staff = [{ id: "st1", name: "Anna", first_name: "Anna", last_name: "K", sort_order: 1, is_active: true, working_hours_enabled: true }];
const clientRow = { id: "c1", first_name: "Eleni", last_name: "P", full_name: "Eleni P", phone: "6900000000" };
const visit = (id: string, services: { name: string; variation: string | null }[]) => ({
  id,
  status: "completed",
  start_time: "2026-10-05T10:00:00",
  service_names: services.map((s) => s.name).join(", "),
  staff_names: "Anna",
  total: 40,
  paid: 40,
  owed: 0,
  total_service_price: 40,
  total_product_price: 0,
  services_paid: services.map((s) => ({ ...s, staff: "Anna", charged: 40 / services.length, paid_with: "card", hidden: null })),
});
const laser = visit("v1", [{ name: "LASER FULL BODY 3 ΣΥΝΕΔΡΙΕΣ 149", variation: "2Η ΣΥΝΕΔΡΙΑ" }]);
const plain = visit("v2", [{ name: "Massage", variation: null }]);
const two = visit("v3", [{ name: "Holistic Therapy", variation: "1 ώρα" }, { name: "Σάουνα", variation: null }]);
const lines = () => [...document.querySelectorAll('[data-testid="history-variation"]')].map((e) => e.textContent!.trim());

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${MONDAY}T08:00:00`) });
  fakeServer();
  await clearOfflineData();
});

describe("HVS1 the booking dialog's past visits", () => {
  test("a visit with a variation has the line, one without has none", async () => {
    saveLogin({ id: "u1", role: "admin", shop_id: "s1" });
    fakeServer({
      "GET /api/v1/clients": { body: [clientRow] },
      "GET /api/v1/clients/c1/past-appointments": { body: [laser, plain, two] },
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
    const parent = mountScreen(Parent).findComponent(Parent);
    await settle();
    (parent.vm as any).appt = {
      id: "a1", version: 2, status: "confirmed", client_id: "c1", first_name: "Eleni", last_name: "P",
      services: [{ service_id: "svc", staff_id: "st1", start_time: `${MONDAY}T10:00:00`, duration_minutes: 60, price_override: 30 }],
    };
    (parent.vm as any).visible = true;
    await settle();
    const rows = [...document.querySelectorAll('[data-testid="past-appointment"]')];
    expect(rows).toHaveLength(3);
    expect(rows[0].querySelector('[data-testid="history-variation"]')!.textContent!.trim()).toBe("2Η ΣΥΝΕΔΡΙΑ");
    expect(rows[1].querySelector('[data-testid="history-variation"]')).toBeNull();
    // Several services: the variation says which one it belongs to.
    expect(rows[2].querySelector('[data-testid="history-variation"]')!.textContent!.trim()).toBe("Holistic Therapy: 1 ώρα");
  });
});

const openDialog = async (component: any, props: Record<string, any>) => {
  saveLogin({ id: "u1", role: "admin", shop_id: "s1" });
  fakeServer({ "GET /api/v1/clients/c1/full": { body: { client: clientRow, history: [laser, plain, two], files: [] } } });
  const Parent = defineComponent({
    data: () => ({ visible: false }),
    render() {
      return h(component, { visible: (this as any).visible, clientId: "c1", ...props });
    },
  });
  const wrapper = mountScreen(Parent);
  (wrapper.findComponent(Parent).vm as any).visible = true;
  await settle();
};

describe("HVS2 the client's full profile history", () => {
  test("shows each visit's variation on its own line", async () => {
    await openDialog(ClientProfileDialog, { initialTab: "History" });
    expect(lines()).toEqual(["2Η ΣΥΝΕΔΡΙΑ", "Holistic Therapy: 1 ώρα"]);
  });
});

describe("HVS3 the client's quick profile", () => {
  test("shows each visit's variation on its own line", async () => {
    await openDialog(ClientQuickProfileDialog, {});
    expect(lines()).toEqual(["2Η ΣΥΝΕΔΡΙΑ", "Holistic Therapy: 1 ώρα"]);
  });
});
