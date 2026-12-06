// The Bonus report and each staff member's bonus rule: the report lists each
// staff member's bonus for the dates, and opened, each day and the services
// that earned it; admins set the rule in the staff form, from a date on.
// a product's seller earns commission on it. redemptions count as the service they stand for. BN1–BN9.
import { describe, expect, test, vi } from "vitest";
import { defineComponent, h, ref } from "vue";
import BookingProducts from "../../client/src/components/booking/bookingProducts.vue";
import { useCalendarStore } from "../../client/src/stores/calendar";
import BonusReportView from "../../client/src/views/BonusReportView.vue";
import StaffView from "../../client/src/views/StaffView.vue";
import ServicesView from "../../client/src/views/ServicesView.vue";
import el from "../../client/src/i18n/locales/el";
import { answerConfirm, fakeServer, mountScreen, pageText, saveLogin, settle } from "./helpers";

const byTestId = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const report = {
  from: "2026-11-01",
  to: "2026-11-30",
  total: 10,
  staff: [
    {
      staff_id: "anna",
      staff_name: "ΑΝΝΑ",
      days_worked: 2,
      minutes: 690,
      extra_minutes: 90,
      hours_bonus: 7.5,
      products_bonus: 0,
      bonus: 7.5,
      products: [],
      days: [
        {
          date: "2026-11-10",
          kind: "percent",
          amount_per_hour: 0,
          threshold_minutes: 300,
          percent: 10,
          minutes: 330,
          extra_minutes: 30,
          bonus: 1.5,
          services: [{ id: 1, start_time: "2026-11-10T13:00:00+02:00", minutes: 60, extra_minutes: 30, price: 30, bonus: 1.5, service_name: "Μασάζ", client_name: "MARIA PAPA" }],
        },
        { date: "2026-11-11", kind: "per_hour", amount_per_hour: 6, threshold_minutes: 300, percent: 10, minutes: 360, extra_minutes: 60, bonus: 6, services: [] },
      ],
    },
    {
      staff_id: "eleni", staff_name: "ΕΛΕΝΗ", days_worked: 0, minutes: 0, extra_minutes: 0, hours_bonus: 0, products_bonus: 2.5, bonus: 2.5, days: [],
      products: [{ id: "ps1", day: "2026-11-12", quantity: 2, total_price: 25, product_name: "Λάδι μασάζ", client_name: null, percent: 10, bonus: 2.5 }],
    },
  ],
};

describe("BN1 the report lists each staff member's bonus for the dates", () => {
  test("hours, the hours past the threshold and the bonus, with the total; this month by default", async () => {
    saveLogin({ id: "u1", role: "admin", shop_id: "s1" });
    const server = fakeServer({ "GET /api/v1/reports/bonus": { body: report } });
    mountScreen(BonusReportView);
    await settle();
    const url = server.called("GET", "/api/v1/reports/bonus")[0].url;
    const now = new Date();
    const first = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`;
    expect(url).toContain(`from=${first}`);
    const table = byTestId("bonus-table")!.textContent!;
    expect(table).toContain("ΑΝΝΑ");
    expect(table).toContain("11,5"); // 690 minutes
    expect(table).toContain("1,5"); // 90 minutes past
    expect(table).toContain("7,50");
    expect(byTestId("bonus-total")!.textContent).toContain("10,00");
    // ΕΛΕΝΗ earned only from products: still listed.
    expect(table).toContain("ΕΛΕΝΗ");
    expect(table).toContain("2,50");
  });

  test("nothing to show: says so", async () => {
    saveLogin({ id: "u1", role: "admin", shop_id: "s1" });
    fakeServer({ "GET /api/v1/reports/bonus": { body: { ...report, staff: [], total: 0 } } });
    mountScreen(BonusReportView);
    await settle();
    expect(pageText()).toContain(el.bonus.empty);
  });
});

describe("BN2 opening a staff member shows each day and the services that earned the bonus", () => {
  test("the day's hours, its rule, and each service's part past the threshold", async () => {
    saveLogin({ id: "u1", role: "admin", shop_id: "s1" });
    fakeServer({ "GET /api/v1/reports/bonus": { body: report } });
    mountScreen(BonusReportView);
    await settle();
    (document.querySelector('[data-testid="bonus-table"] .p-datatable-row-toggle-button') as HTMLElement).click();
    await settle();
    const days = byTestId("bonus-days-anna")!.textContent!;
    expect(document.querySelectorAll('[data-testid="bonus-day"]')).toHaveLength(2);
    expect(days).toContain("Μασάζ");
    expect(days).toContain("MARIA PAPA");
    expect(days).toContain("30′");
    expect(days).toContain("10%");
    expect(days).toContain("6,00");
    expect(days).toContain("6 €/ώρα"); // the second day's rule pays per hour
  });
});

const staffMember = { id: "st1", name: "ΑΝΝΑ ΠΑΠΑ", capacity: 1, service_ids: [], visible_in_calendar: true, is_active: true };
const openStaffForm = async (role: "admin" | "frontdesk", routes: Record<string, any> = {}) => {
  saveLogin({ id: "u1", role, shop_id: "s1" });
  const server = fakeServer({
    "GET /api/v1/staff": { body: [staffMember] },
    "GET /api/v1/services": { body: [] },
    "GET /api/v1/staff/st1/bonus-rules": { body: { rules: [], current: { enabled: true, kind: "percent", threshold_minutes: 300, percent: 10, amount_per_hour: 0 }, today: "2026-11-17" } },
    "GET /api/v1/staff/st1/product-commission-rules": { body: { rules: [], current: { enabled: false, percent: 0 }, today: "2026-11-17" } },
    "GET /api/v1/staff/st1/target-rules": { body: { rules: [], current: { enabled: false, steps: [] }, today: "2026-11-17" } },
    "GET /api/v1/staff/st1/review-rules": { body: { rules: [], current: { enabled: false, amount_per_review: 0 }, today: "2026-11-17" } },
    ...routes,
  });
  mountScreen(StaffView);
  await settle();
  (document.querySelector(`[aria-label="${el.staff.tooltips.edit}"]`) as HTMLElement).click();
  await settle();
  return server;
};

describe("SF2 the staff form in tabs", () => {
  const shown = (id: string) => byTestId(id)!.style.display !== "none";
  test("opens on the details; the bonus has its own tab, for admins only", async () => {
    await openStaffForm("admin");
    expect(shown("staff-tab-panel-details")).toBe(true);
    expect(shown("staff-tab-panel-bonus")).toBe(false);
    byTestId("staff-tab-bonus")!.click();
    await settle();
    expect(shown("staff-tab-panel-bonus")).toBe(true);
    expect(shown("staff-tab-panel-details")).toBe(false);
  });

  test("front desk has no bonus tab", async () => {
    await openStaffForm("frontdesk");
    expect(byTestId("staff-tab-bonus")).toBeNull();
    expect(byTestId("staff-tab-services")).not.toBeNull();
  });
});

describe("BN3 who sets the bonus rule", () => {
  test("admins see it in the staff form, with today's rule", async () => {
    await openStaffForm("admin");
    expect(byTestId("staff-bonus")).not.toBeNull();
    expect(byTestId("bonus-current")!.textContent).toContain("5");
    expect(byTestId("bonus-current")!.textContent).toContain("10%");
  });

  test("frontdesk doesn't, and nothing about it is fetched", async () => {
    const server = await openStaffForm("frontdesk");
    expect(byTestId("staff-bonus")).toBeNull();
    expect(server.called("GET", "/api/v1/staff/st1/bonus-rules")).toHaveLength(0);
  });
});

// Rules are added with "+" and saved by the staff form's one Save.
const setNumber = async (id: string, value: string) => {
  const input = byTestId(id)!.querySelector("input") as HTMLInputElement;
  input.value = value;
  input.dispatchEvent(new Event("input"));
  input.dispatchEvent(new Event("blur"));
  await settle();
};
const press = async (id: string) => {
  byTestId(id)!.click();
  await settle();
};
const footerButton = (label: string) =>
  [...document.querySelectorAll<HTMLElement>(".p-dialog-footer button")].find((b) => b.textContent?.includes(label))!;
const saveStaffForm = async () => {
  footerButton(el.common.save).click();
  await settle();
};
const ruleSaves = { "PUT /api/v1/staff/st1": { body: { success: true } }, "POST /api/v1/staff/st1/bonus-rules": { status: 201, body: { rules: [] } } };

describe("BN4 changing the rule from a date", () => {
  test("hours are sent as minutes, with the date it applies from, when the staff form is saved", async () => {
    const server = await openStaffForm("admin", ruleSaves);
    await setNumber("bonus-hours", "4,5");
    await setNumber("bonus-percent", "12");
    await press("bonus-add");
    expect(server.called("POST", "/api/v1/staff/st1/bonus-rules")).toHaveLength(0);
    expect(byTestId("bonus-rule")!.dataset.pending).toBe("true");
    expect(byTestId("bonus-rule-unsaved")).not.toBeNull();
    await saveStaffForm();
    const body = server.called("POST", "/api/v1/staff/st1/bonus-rules")[0]?.body;
    expect(body).toMatchObject({ enabled: true, threshold_minutes: 270, percent: 12 });
    expect(body.effective_from).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(document.querySelector(".p-dialog")).toBeNull();
  });

  test("there's one Save: no save button per rule", async () => {
    await openStaffForm("admin");
    const labels = [...document.querySelectorAll<HTMLElement>(".p-dialog button")].map((b) => b.textContent?.trim());
    expect(labels.filter((l) => l === el.common.save)).toHaveLength(1);
    expect(byTestId("bonus-add")).not.toBeNull();
    expect(byTestId("commission-add")).not.toBeNull();
  });

  test("a rule added twice for the same date is sent once, the last one", async () => {
    const server = await openStaffForm("admin", ruleSaves);
    await press("bonus-add");
    await setNumber("bonus-percent", "15");
    await press("bonus-add");
    expect(document.querySelectorAll('[data-testid="bonus-rule"]')).toHaveLength(1);
    await saveStaffForm();
    const posts = server.called("POST", "/api/v1/staff/st1/bonus-rules");
    expect(posts).toHaveLength(1);
    expect(posts[0].body.percent).toBe(15);
  });

  test("Cancel sends nothing", async () => {
    const server = await openStaffForm("admin", ruleSaves);
    await press("bonus-add");
    footerButton(el.common.cancel).click();
    await settle();
    expect(server.called("POST", "/api/v1/staff/st1/bonus-rules")).toHaveLength(0);
  });

  test("an earlier rule taken off the list is deleted when the form is saved", async () => {
    const server = await openStaffForm("admin", {
      "PUT /api/v1/staff/st1": { body: { success: true } },
      "GET /api/v1/staff/st1/bonus-rules": {
        body: { rules: [{ id: "r1", effective_from: "2026-11-01", enabled: false, threshold_minutes: 300, percent: 10 }], current: { enabled: false, threshold_minutes: 300, percent: 10 }, today: "2026-11-17" },
      },
      "DELETE /api/v1/staff/st1/bonus-rules/r1": { body: { rules: [] } },
    });
    expect(byTestId("bonus-rule")!.textContent).toContain(el.bonus.rules.off);
    (byTestId("bonus-rule")!.querySelector("button") as HTMLElement).click();
    await settle();
    expect(byTestId("bonus-rule")).toBeNull();
    expect(server.called("DELETE", "/api/v1/staff/st1/bonus-rules/r1")).toHaveLength(0);
    await saveStaffForm();
    expect(server.called("DELETE", "/api/v1/staff/st1/bonus-rules/r1")).toHaveLength(1);
  });

  test("a rule that fails to save keeps the dialog open, and Save again sends only what's left", async () => {
    let fail = true;
    const server = await openStaffForm("admin", {
      "PUT /api/v1/staff/st1": { body: { success: true } },
      "POST /api/v1/staff/st1/bonus-rules": { status: 201, body: { rules: [] } },
      "POST /api/v1/staff/st1/product-commission-rules": () => (fail ? { status: 500, body: { error: "x" } } : { status: 201, body: { rules: [] } }),
    });
    await press("bonus-add");
    await press("commission-add");
    await saveStaffForm();
    expect(document.querySelector(".p-dialog")).not.toBeNull();
    expect(pageText()).toContain(el.bonus.rules.saveFailed);
    fail = false;
    await saveStaffForm();
    expect(server.called("POST", "/api/v1/staff/st1/bonus-rules")).toHaveLength(1);
    expect(server.called("POST", "/api/v1/staff/st1/product-commission-rules")).toHaveLength(2);
    expect(document.querySelector(".p-dialog")).toBeNull();
  });

  test("a new staff member gets the rules added before their first save", async () => {
    saveLogin({ id: "u1", role: "admin", shop_id: "s1" });
    const server = fakeServer({
      "GET /api/v1/staff": { body: [] },
      "GET /api/v1/services": { body: [] },
      "POST /api/v1/staff": { body: { success: true, id: "new1" } },
      "POST /api/v1/staff/new1/product-commission-rules": { status: 201, body: { rules: [] } },
    });
    mountScreen(StaffView);
    await settle();
    [...document.querySelectorAll<HTMLElement>("button")].find((b) => b.textContent?.includes(el.staff.addNew))!.click();
    await settle();
    expect(server.calls.filter((c) => c.path.includes("rules"))).toHaveLength(0);
    (byTestId("commission-enabled")!.querySelector("input") as HTMLInputElement).click();
    await settle();
    await press("commission-add");
    await saveStaffForm();
    expect(server.called("POST", "/api/v1/staff")).toHaveLength(1);
    expect(server.called("POST", "/api/v1/staff/new1/product-commission-rules")[0]?.body).toMatchObject({ enabled: true, percent: 10 });
    expect(server.called("POST", "/api/v1/staff/new1/bonus-rules")).toHaveLength(0);
  });

  test("a new staff member whose rule fails: Save again updates them (not a second one) and still sends the rule", async () => {
    saveLogin({ id: "u1", role: "admin", shop_id: "s1" });
    let fail = true;
    const server = fakeServer({
      "GET /api/v1/staff": { body: [] },
      "GET /api/v1/services": { body: [] },
      "POST /api/v1/staff": { body: { success: true, id: "new1" } },
      "PUT /api/v1/staff/new1": { body: { success: true } },
      "POST /api/v1/staff/new1/product-commission-rules": () => (fail ? { status: 500, body: { error: "x" } } : { status: 201, body: { rules: [] } }),
    });
    mountScreen(StaffView);
    await settle();
    [...document.querySelectorAll<HTMLElement>("button")].find((b) => b.textContent?.includes(el.staff.addNew))!.click();
    await settle();
    await press("commission-add");
    await saveStaffForm();
    expect(byTestId("commission-rule")!.dataset.pending).toBe("true");
    fail = false;
    await saveStaffForm();
    expect(server.called("POST", "/api/v1/staff")).toHaveLength(1);
    expect(server.called("PUT", "/api/v1/staff/new1")).toHaveLength(1);
    expect(server.called("POST", "/api/v1/staff/new1/product-commission-rules")).toHaveLength(2);
    expect(document.querySelector(".p-dialog")).toBeNull();
  });
});

describe("BN5 a rule can pay an amount per extra hour", () => {
  test("picking € per extra hour asks for the amount and sends it, with the kind", async () => {
    const server = await openStaffForm("admin", ruleSaves);
    [...byTestId("bonus-kind")!.querySelectorAll<HTMLElement>("button")].find((b) => b.textContent?.includes(el.bonus.rules.kinds.per_hour))!.click();
    await settle();
    expect(byTestId("bonus-percent")).toBeNull();
    expect((byTestId("bonus-add") as HTMLButtonElement).disabled).toBe(true);
    await setNumber("bonus-hours", "4");
    await setNumber("bonus-amount", "4");
    await press("bonus-add");
    await saveStaffForm();
    expect(server.called("POST", "/api/v1/staff/st1/bonus-rules")[0]?.body).toMatchObject({ kind: "per_hour", threshold_minutes: 240, amount_per_hour: 4 });
  });

  test("today's per-hour rule is shown as such", async () => {
    await openStaffForm("admin", {
      "GET /api/v1/staff/st1/bonus-rules": { body: { rules: [], current: { enabled: true, kind: "per_hour", threshold_minutes: 240, percent: 10, amount_per_hour: 4 }, today: "2026-11-17" } },
    });
    expect(byTestId("bonus-current")!.textContent).toContain("4 € ανά επιπλέον ώρα");
  });

  test("switching the bonus off from a date still has its +", async () => {
    const server = await openStaffForm("admin", ruleSaves);
    (byTestId("bonus-enabled")!.querySelector("input") as HTMLInputElement).click();
    await settle();
    await press("bonus-add");
    await saveStaffForm();
    expect(server.called("POST", "/api/v1/staff/st1/bonus-rules")[0]?.body).toMatchObject({ enabled: false });
  });
});

describe("BN6 product commission is switched on in the staff form", () => {
  test("off by default; switched on, it's saved with its percentage from a date", async () => {
    const server = await openStaffForm("admin", {
      "PUT /api/v1/staff/st1": { body: { success: true } },
      "GET /api/v1/staff/st1/product-commission-rules": { body: { rules: [], current: { enabled: false, percent: 0 }, today: "2026-11-17" } },
      "POST /api/v1/staff/st1/product-commission-rules": { status: 201, body: { rules: [] } },
    });
    expect(byTestId("commission-current")!.textContent).toContain(el.bonus.commission.off);
    (byTestId("commission-enabled")!.querySelector("input") as HTMLInputElement).click();
    await settle();
    await press("commission-add");
    await saveStaffForm();
    const body = server.called("POST", "/api/v1/staff/st1/product-commission-rules")[0]?.body;
    expect(body).toMatchObject({ enabled: true, percent: 10 });
    expect(body.effective_from).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  test("frontdesk doesn't see it", async () => {
    await openStaffForm("frontdesk");
    expect(byTestId("staff-commission")).toBeNull();
  });
});

describe("BN7 picking who sold a product", () => {
  const mountProducts = async (sellers: any[], defaultSellerId: string | null, rows: any[] = []) => {
    saveLogin({ id: "u1", role: "frontdesk", shop_id: "s1" });
    fakeServer({ "GET /api/v1/product-sellers": { body: sellers } });
    const calendar = useCalendarStore();
    calendar.resources = [{ id: "st9", name: "ΠΑΛΙΑ ΠΩΛΗΤΡΙΑ" }] as any;
    const model = ref<any[]>(rows);
    mountScreen(defineComponent({
      render: () => h(BookingProducts, { modelValue: model.value, "onUpdate:modelValue": (v: any[]) => (model.value = v), allProducts: [], defaultSellerId }),
    }));
    await settle();
    return model;
  };
  const addProduct = async () => {
    [...document.querySelectorAll<HTMLElement>("button")].find((b) => b.textContent?.includes(el.bookingProducts.addProduct))!.click();
    await settle();
  };

  test("a new product's seller is the booking's therapist when they earn commission", async () => {
    const model = await mountProducts([{ id: "st1", name: "ΑΝΝΑ" }], "st1");
    await addProduct();
    expect(model.value[0].staff_id).toBe("st1");
    expect(byTestId("product-seller")!.textContent).toContain("ΑΝΝΑ");
  });

  test("a therapist without commission isn't filled in; nobody is", async () => {
    const model = await mountProducts([{ id: "st1", name: "ΑΝΝΑ" }], "st2");
    await addProduct();
    expect(model.value[0].staff_id).toBeNull();
  });

  test("nobody earns commission: no seller to pick", async () => {
    await mountProducts([], "st1");
    await addProduct();
    expect(byTestId("product-seller")).toBeNull();
  });

  test("a seller picked before stays shown, even if their commission is now off", async () => {
    await mountProducts([{ id: "st1", name: "ΑΝΝΑ" }], null, [{ product_id: null, staff_id: "st9", quantity: 1, price: 5 }]);
    expect(byTestId("product-seller")!.textContent).toContain("ΠΑΛΙΑ ΠΩΛΗΤΡΙΑ");
  });
});

describe("BN8 offline, the seller is left to the server", () => {
  test("the list can't load: no seller is sent, so the booking's therapist is kept as before", async () => {
    saveLogin({ id: "u1", role: "frontdesk", shop_id: "s1" });
    fakeServer({ "GET /api/v1/product-sellers": "network-down" });
    const model = ref<any[]>([]);
    mountScreen(defineComponent({
      render: () => h(BookingProducts, { modelValue: model.value, "onUpdate:modelValue": (v: any[]) => (model.value = v), allProducts: [], defaultSellerId: "st1" }),
    }));
    await settle();
    [...document.querySelectorAll<HTMLElement>("button")].find((b) => b.textContent?.includes(el.bookingProducts.addProduct))!.click();
    await settle();
    expect("staff_id" in model.value[0]).toBe(false);
  });
});

describe("BN9 a redemption counts as the service it stands for", () => {
  test("the report marks it and says what it counted as", async () => {
    saveLogin({ id: "u1", role: "admin", shop_id: "s1" });
    const withRedemption = structuredClone(report);
    withRedemption.staff[0].days[0].services[0] = { ...withRedemption.staff[0].days[0].services[0], service_name: "ΕΞΑΓΥΡΩΣΗ HOLISTIC", is_redemption: true, price: 32, bonus: 1.6 };
    fakeServer({ "GET /api/v1/reports/bonus": { body: withRedemption } });
    mountScreen(BonusReportView);
    await settle();
    (document.querySelector('[data-testid="bonus-table"] .p-datatable-row-toggle-button') as HTMLElement).click();
    await settle();
    expect(byTestId("bonus-redemption")!.textContent).toContain(el.bonus.redemption);
    expect(byTestId("bonus-days-anna")!.textContent).toContain("32,00");
  });

  const openService = async (service: any, routes: Record<string, any> = {}) => {
    saveLogin({ id: "u1", role: "admin", shop_id: "s1" });
    const server = fakeServer({
      "GET /api/v1/services": { body: [service, { id: "reg", name: "HOLISTIC", category: "Hot", price: 32, duration_minutes: 60, is_active: true }, { id: "red2", name: "ΕΞΑΓΥΡΩΣΗ SPORT", category: "Εξαργύρωση", price: 0, duration_minutes: 60, is_active: true }] },
      "GET /api/v1/staff": { body: [] },
      ...routes,
    });
    mountScreen(ServicesView);
    await settle();
    [...document.querySelectorAll<HTMLElement>(`button[title="${el.common.edit}"]`)][0].click();
    await settle();
    return server;
  };

  test("in the service form, a redemption picks the service it counts as", async () => {
    const server = await openService(
      { id: "red1", name: "ΕΞΑΓΥΡΩΣΗ HOLISTIC", category: "Εξαργύρωση", price: 0, duration_minutes: 60, is_active: true, bonus_service_id: null },
      { "PUT /api/v1/services/red1": { body: { success: true } } },
    );
    expect(byTestId("service-bonus-link")).not.toBeNull();
    byTestId("service-bonus-service")!.click();
    await settle();
    const options = [...document.querySelectorAll<HTMLElement>(".p-select-option")].map((o) => o.textContent?.trim());
    expect(options.some((o) => o?.startsWith("HOLISTIC"))).toBe(true);
    expect(options.some((o) => o?.includes("ΕΞΑΓΥΡΩΣΗ"))).toBe(false); // never another redemption
    [...document.querySelectorAll<HTMLElement>(".p-select-option")].find((o) => o.textContent?.startsWith("HOLISTIC"))!
      .dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    await settle();
    [...document.querySelectorAll<HTMLElement>(".p-dialog-footer button")].find((b) => b.textContent?.includes(el.common.save))!.click();
    await settle();
    expect(server.called("PUT", "/api/v1/services/red1")[0]?.body.bonus_service_id).toBe("reg");
  });

  // Requirement changed (Nov 2026): a package's sessions count as another
  // service too, and any service can earn a fixed bonus instead of the percent.
  test("any service can count as another one and can have a fixed bonus, sent when saved", async () => {
    const server = await openService(
      { id: "s1", name: "AAA MASSAGE", category: "Hot", price: 30, duration_minutes: 60, is_active: true, bonus_fixed: "2.20" },
      { "PUT /api/v1/services/s1": { body: { success: true } } },
    );
    expect(byTestId("service-bonus-link")).not.toBeNull();
    expect(byTestId("service-bonus-fixed")).not.toBeNull();
    [...document.querySelectorAll<HTMLElement>(".p-dialog-footer button")].find((b) => b.textContent?.includes(el.common.save))!.click();
    await settle();
    expect(server.called("PUT", "/api/v1/services/s1")[0]?.body.bonus_fixed).toBe(2.2);
  });
});

describe("BN10 a sales target bonus with steps, set in the staff form", () => {
  test("off by default; switched on, its steps are sent lowest first when the staff form is saved", async () => {
    const server = await openStaffForm("admin", {
      "PUT /api/v1/staff/st1": { body: { success: true } },
      "POST /api/v1/staff/st1/target-rules": { status: 201, body: { rules: [] } },
    });
    expect(byTestId("staff-target")).not.toBeNull();
    expect(byTestId("target-current")?.textContent ?? "").not.toContain("→");
    (byTestId("target-enabled")!.querySelector("input") as HTMLInputElement).click();
    await settle();
    // The first step is filled in as €2.500 → €300; add a higher one.
    await press("target-add-step");
    await setNumber("target-sales-1", "3500");
    await setNumber("target-bonus-1", "500");
    await press("target-add");
    expect(byTestId("target-rule")!.textContent).toContain("→");
    await saveStaffForm();
    const body = server.called("POST", "/api/v1/staff/st1/target-rules")[0]?.body;
    expect(body).toMatchObject({ enabled: true, steps: [{ target: 2500, bonus: 300 }, { target: 3500, bonus: 500 }] });
  });

  test("two steps with the same target can't be added", async () => {
    await openStaffForm("admin");
    (byTestId("target-enabled")!.querySelector("input") as HTMLInputElement).click();
    await settle();
    await press("target-add-step");
    await setNumber("target-sales-1", "2500");
    await setNumber("target-bonus-1", "10");
    expect((byTestId("target-add") as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("BN11 a review bonus for front desk, set in the staff form", () => {
  test("switched on at €3 a review by default, sent with the staff form", async () => {
    const server = await openStaffForm("admin", {
      "PUT /api/v1/staff/st1": { body: { success: true } },
      "POST /api/v1/staff/st1/review-rules": { status: 201, body: { rules: [] } },
    });
    (byTestId("reviews-enabled")!.querySelector("input") as HTMLInputElement).click();
    await settle();
    await press("reviews-add");
    await saveStaffForm();
    expect(server.called("POST", "/api/v1/staff/st1/review-rules")[0]?.body).toMatchObject({ enabled: true, amount_per_review: 3 });
  });

  test("frontdesk users don't see either section", async () => {
    await openStaffForm("frontdesk");
    expect(byTestId("staff-target")).toBeNull();
    expect(byTestId("staff-reviews")).toBeNull();
  });
});

describe("BN12 the Bonus page: review counts per month, and the monthly bonuses", () => {
  const monthly = {
    from: "2026-11-01",
    to: "2026-11-30",
    total: 324,
    review_months: [{ month: "2026-11", start_count: 100, end_count: null }],
    staff: [
      {
        staff_id: "anna", staff_name: "ΑΝΝΑ", days_worked: 0, minutes: 0, extra_minutes: 0,
        hours_bonus: 0, products_bonus: 0, target_bonus: 300, reviews_bonus: 0, bonus: 300,
        days: [], products: [], reviews: [],
        targets: [{ month: "2026-11", sales: 2600, steps: [], reached: { target: 2500, bonus: 300 }, next: { target: 3500, bonus: 500 }, bonus: 300 }],
      },
      {
        staff_id: "desk", staff_name: "ΡΕΣΕΨΙΟΝ", days_worked: 0, minutes: 0, extra_minutes: 0,
        hours_bonus: 0, products_bonus: 0, target_bonus: 0, reviews_bonus: 24, bonus: 24,
        days: [], products: [], targets: [],
        reviews: [{ month: "2026-11", start_count: 100, end_count: 108, reviews: 8, amount_per_review: 3, bonus: 24 }],
      },
    ],
  };
  const openPage = async (routes: Record<string, any> = {}) => {
    saveLogin({ id: "u1", role: "admin", shop_id: "s1" });
    const server = fakeServer({ "GET /api/v1/reports/bonus": { body: monthly }, ...routes });
    mountScreen(BonusReportView);
    await settle();
    return server;
  };

  test("the two counts are typed in per month and saved; the new reviews are shown", async () => {
    const server = await openPage({ "PUT /api/v1/reports/bonus/reviews/2026-11": { body: {} } });
    expect((byTestId("bonus-reviews-save") as HTMLButtonElement).disabled).toBe(true);
    expect(byTestId("reviews-gained-2026-11")!.textContent).toContain("—");
    await setNumber("reviews-end-2026-11", "108");
    expect(byTestId("reviews-gained-2026-11")!.textContent).toContain("8");
    await press("bonus-reviews-save");
    expect(server.called("PUT", "/api/v1/reports/bonus/reviews/2026-11")[0]?.body).toEqual({ start_count: 100, end_count: 108 });
    expect(server.called("GET", "/api/v1/reports/bonus").length).toBeGreaterThan(1);
  });

  test("an end count below the start can't be saved", async () => {
    await openPage();
    await setNumber("reviews-end-2026-11", "90");
    expect(byTestId("reviews-gained-2026-11")!.textContent).toContain(el.bonus.reviews.endBelowStart);
    expect((byTestId("bonus-reviews-save") as HTMLButtonElement).disabled).toBe(true);
  });

  test("each staff member's target and review bonus, with the month's details", async () => {
    await openPage();
    const table = byTestId("bonus-table")!.textContent!;
    expect(table).toContain(el.bonus.targetBonus);
    expect(table).toContain(el.bonus.reviewsBonus);
    expect(table).toContain("300,00");
    expect(table).toContain("24,00");
    // Open both rows (the buttons are drawn again after each).
    for (const i of [0, 1]) {
      document.querySelectorAll<HTMLElement>('[data-testid="bonus-table"] .p-datatable-row-toggle-button')[i].click();
      await settle();
    }
    const target = byTestId("bonus-targets-anna")!.textContent!;
    expect(target).toContain("2.600,00");
    expect(target).toContain("3.500,00"); // the next step
    expect(byTestId("bonus-review-months-desk")!.textContent).toContain("100 → 108");
  });
});

describe("BN13 the staff form shows one kind of bonus at a time, picked from a list", () => {
  const visible = (id: string) => (byTestId(id)!.style.display ?? "") !== "none";
  const pickSection = async (value: string) => {
    byTestId("bonus-section")!.click();
    await settle();
    const option = byTestId(`bonus-section-${value}`)!.closest(".p-select-option") as HTMLElement;
    // PrimeVue picks an option on mousedown, not click.
    option.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    await settle();
  };

  test("the hours bonus first; picking another kind shows only its fields", async () => {
    await openStaffForm("admin");
    expect(visible("staff-bonus")).toBe(true);
    expect(visible("staff-target")).toBe(false);
    expect(visible("staff-reviews")).toBe(false);
    await pickSection("target");
    expect(visible("staff-target")).toBe(true);
    expect(visible("staff-bonus")).toBe(false);
  });

  test("each kind in the list says what's in force today", async () => {
    await openStaffForm("admin");
    byTestId("bonus-section")!.click();
    await settle();
    expect(byTestId("bonus-section-hours")!.textContent).toContain("10%");
    expect(byTestId("bonus-section-commission")!.textContent).toContain(el.bonus.commission.off);
  });

  test("a rule added under one kind is kept when another is picked, and marked; Save sends both", async () => {
    const server = await openStaffForm("admin", {
      "PUT /api/v1/staff/st1": { body: { success: true } },
      "POST /api/v1/staff/st1/review-rules": { status: 201, body: { rules: [] } },
      "POST /api/v1/staff/st1/product-commission-rules": { status: 201, body: { rules: [] } },
    });
    await pickSection("reviews");
    (byTestId("reviews-enabled")!.querySelector("input") as HTMLInputElement).click();
    await settle();
    await press("reviews-add");
    await pickSection("commission");
    (byTestId("commission-enabled")!.querySelector("input") as HTMLInputElement).click();
    await settle();
    await press("commission-add");
    byTestId("bonus-section")!.click();
    await settle();
    expect(byTestId("bonus-section-reviews")!.textContent).toContain(el.bonus.rules.unsaved);
    expect(byTestId("bonus-section-target")!.textContent).not.toContain(el.bonus.rules.unsaved);
    await saveStaffForm();
    expect(server.called("POST", "/api/v1/staff/st1/review-rules")).toHaveLength(1);
    expect(server.called("POST", "/api/v1/staff/st1/product-commission-rules")).toHaveLength(1);
  });
});

describe("BN14 a change typed in but not added with + isn't lost", () => {
  const allSaves = {
    ...ruleSaves,
    "POST /api/v1/staff/st1/product-commission-rules": { status: 201, body: { rules: [] } },
  };

  test("Save adds it: a new percentage is sent, from the date picked", async () => {
    const server = await openStaffForm("admin", allSaves);
    await setNumber("bonus-percent", "15");
    // Marked as not saved yet, before Save.
    expect(byTestId("bonus-rule-unsaved")).not.toBeNull();
    await saveStaffForm();
    const posts = server.called("POST", "/api/v1/staff/st1/bonus-rules");
    expect(posts).toHaveLength(1);
    expect(posts[0].body).toMatchObject({ enabled: true, kind: "percent", threshold_minutes: 300, percent: 15 });
    expect(posts[0].body.effective_from).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(document.querySelector(".p-dialog")).toBeNull();
  });

  test("also in a section not on show: commission switched on while the hours bonus is shown", async () => {
    const server = await openStaffForm("admin", allSaves);
    (byTestId("commission-enabled")!.querySelector("input") as HTMLInputElement).click();
    await settle();
    await saveStaffForm();
    expect(server.called("POST", "/api/v1/staff/st1/product-commission-rules")[0]?.body).toMatchObject({ enabled: true, percent: 10 });
    expect(server.called("POST", "/api/v1/staff/st1/bonus-rules")).toHaveLength(0);
  });

  test("added with + and then left alone: sent once", async () => {
    const server = await openStaffForm("admin", allSaves);
    await setNumber("bonus-percent", "15");
    await press("bonus-add");
    await saveStaffForm();
    expect(server.called("POST", "/api/v1/staff/st1/bonus-rules")).toHaveLength(1);
  });

  test("nothing changed, or changed and put back: no rule is sent", async () => {
    const server = await openStaffForm("admin", allSaves);
    await setNumber("bonus-percent", "15");
    await setNumber("bonus-percent", "10");
    expect(byTestId("bonus-rule-unsaved")).toBeNull();
    await saveStaffForm();
    expect(server.called("PUT", "/api/v1/staff/st1")).toHaveLength(1);
    expect(server.called("POST", "/api/v1/staff/st1/bonus-rules")).toHaveLength(0);
    expect(server.called("POST", "/api/v1/staff/st1/product-commission-rules")).toHaveLength(0);
  });

  test("an incomplete change stops Save before anything is saved, and says why", async () => {
    const server = await openStaffForm("admin", allSaves);
    [...byTestId("bonus-kind")!.querySelectorAll<HTMLElement>("button")].find((b) => b.textContent?.includes(el.bonus.rules.kinds.per_hour))!.click();
    await settle();
    await saveStaffForm();
    expect(server.called("PUT", "/api/v1/staff/st1")).toHaveLength(0);
    expect(server.called("POST", "/api/v1/staff/st1/bonus-rules")).toHaveLength(0);
    expect(pageText()).toContain(el.bonus.rules.incomplete);
    expect(document.querySelector(".p-dialog")).not.toBeNull();
    // Finished: Save goes through.
    await setNumber("bonus-amount", "4");
    await saveStaffForm();
    expect(server.called("POST", "/api/v1/staff/st1/bonus-rules")[0]?.body).toMatchObject({ kind: "per_hour", amount_per_hour: 4 });
  });
});

describe("BN15 laser by the hour, a deduction per service and a fixed amount up to 30′ past, on the hours rule", () => {
  test("from the shop's default rule (€2.20 up to 30′ past, nothing else), the three amounts are sent", async () => {
    const server = await openStaffForm("admin", {
      // What the server answers for a staff member without a rule (domain/bonus.js DEFAULT_RULE).
      "GET /api/v1/staff/st1/bonus-rules": {
        body: {
          rules: [],
          current: { enabled: true, kind: "percent", threshold_minutes: 300, percent: 10, amount_per_hour: 0, laser_amount_per_hour: null, deduction_per_service: 0, last_service_fixed: 2.2 },
          today: "2026-11-21",
        },
      },
      "PUT /api/v1/staff/st1": { body: { success: true } },
      "POST /api/v1/staff/st1/bonus-rules": { status: 201, body: { rules: [] } },
    });
    await setNumber("bonus-laser", "4");
    await setNumber("bonus-deduction", "15");
    await press("bonus-add");
    expect(byTestId("bonus-rule")!.textContent).toContain("laser");
    await saveStaffForm();
    expect(server.called("POST", "/api/v1/staff/st1/bonus-rules")[0]?.body).toMatchObject({
      kind: "percent",
      laser_amount_per_hour: 4,
      deduction_per_service: 15,
      last_service_fixed: 2.2,
    });
  });

  test("today's rule is filled in, and described with its extras", async () => {
    await openStaffForm("admin", {
      "GET /api/v1/staff/st1/bonus-rules": {
        body: {
          rules: [],
          current: { enabled: true, kind: "percent", threshold_minutes: 240, percent: 10, amount_per_hour: 0, laser_amount_per_hour: 4, deduction_per_service: 15, last_service_fixed: 2.2 },
          today: "2026-11-21",
        },
      },
    });
    const today = byTestId("bonus-current")!.textContent!;
    expect(today).toContain("laser 4 €/ώρα");
    expect(today).toContain("τιμή − 15 €");
    expect(today).toContain("2,20 €");
    expect((byTestId("bonus-laser")!.querySelector("input") as HTMLInputElement).value).toContain("4,00");
  });

  test("the extras are for the percent kind only", async () => {
    await openStaffForm("admin");
    expect(byTestId("bonus-extras")).not.toBeNull();
    [...byTestId("bonus-kind")!.querySelectorAll<HTMLElement>("button")].find((b) => b.textContent?.includes(el.bonus.rules.kinds.per_hour))!.click();
    await settle();
    expect(byTestId("bonus-extras")).toBeNull();
  });
});

describe("BN16 the report says how each service past the threshold was paid", () => {
  test("laser by the hour, the fixed amount up to 30′ past, and the percent after the deduction", async () => {
    saveLogin({ id: "u1", role: "admin", shop_id: "s1" });
    const services = [
      { id: 1, start_time: "2026-11-10T12:00:00+02:00", service_name: "PURE FACIAL", client_name: null, price: 45, minutes: 120, extra_minutes: 60, bonus: 1.5, how: "percent", base: 30, deduction: 15 },
      { id: 2, start_time: "2026-11-10T14:00:00+02:00", service_name: "Laser 755nm - Πόδια", client_name: null, price: 70, minutes: 60, extra_minutes: 60, bonus: 4, how: "laser", base: 55, deduction: 15 },
      { id: 3, start_time: "2026-11-10T15:00:00+02:00", service_name: "PURE FACIAL", client_name: null, price: 45, minutes: 30, extra_minutes: 30, bonus: 2.2, how: "last", base: 30, deduction: 15 },
      // Under 30′ (Nov 2026): 10% of its price.
      { id: 4, start_time: "2026-11-10T15:30:00+02:00", service_name: "Express", client_name: null, price: 25, minutes: 20, extra_minutes: 20, bonus: 2.5, how: "short_percent", base: 10, deduction: 15 },
    ];
    const day = { date: "2026-11-10", kind: "percent", threshold_minutes: 240, percent: 10, amount_per_hour: 0, laser_amount_per_hour: 4, deduction_per_service: 15, last_service_fixed: 2.2, minutes: 390, extra_minutes: 150, bonus: 7.7, services };
    fakeServer({
      "GET /api/v1/reports/bonus": {
        body: { from: "2026-11-01", to: "2026-11-30", total: 7.7, review_months: [], staff: [{ staff_id: "evi", staff_name: "ΕΥΗ", days_worked: 1, minutes: 390, extra_minutes: 150, hours_bonus: 7.7, products_bonus: 0, target_bonus: 0, reviews_bonus: 0, bonus: 7.7, days: [day], products: [], targets: [], reviews: [] }] },
      },
    });
    mountScreen(BonusReportView);
    await settle();
    (document.querySelector('[data-testid="bonus-table"] .p-datatable-row-toggle-button') as HTMLElement).click();
    await settle();
    const how = [...document.querySelectorAll('[data-testid="bonus-how"]')].map((e) => e.textContent!.trim());
    expect(how[0]).toContain("30,00");
    expect(how[1]).toContain("laser");
    expect(how[2]).toContain(el.bonus.howLast);
    expect(how[3]).toContain(el.bonus.howShortPercent);
    expect(byTestId("bonus-days-evi")!.textContent).toContain("laser 4 €/ώρα");
  });
});

// Changed (Dec 2026): the calendar shows the appointments the bonus counts,
// completed ones and past ones that weren't cancelled or no-shows (before:
// completed only).
describe("BN17 each staff member's appointments that count for the bonus on a calendar", () => {
  // This month's 1st: the Bonus page opens on this month, and the calendar
  // on its 1st (the month, and the week holding the 1st).
  const now = new Date();
  const at = (hh: number) => new Date(now.getFullYear(), now.getMonth(), 1, hh, 0).toISOString();
  const appt = (id: string, status: string, client: string, lines: [string, string, number][]) => ({
    id, status, is_block: false, first_name: client, last_name: "", client_phone: "6900000000",
    total_cost: lines.reduce((sum, [, , price]) => sum + price, 0), deposit_amount: 0, internal_notes: null,
    services: lines.map(([staff_id, service_name, price], i) => ({
      staff_id, service_name, charged: price, price, duration_minutes: 60, start_time: at(10 + i), hidden: null,
    })),
  });

  test("the icon opens a month calendar with only their counted appointments; one opens its details", async () => {
    saveLogin({ id: "u1", role: "admin", shop_id: "s1" });
    fakeServer({
      "GET /api/v1/reports/bonus": { body: report },
      "GET /api/v1/appointments": {
        body: [
          appt("done", "completed", "MARIA", [["anna", "Μασάζ", 30]]),
          appt("missed", "no-show", "SOFIA", [["anna", "Μασάζ", 30]]),
          appt("other", "completed", "NIKI", [["eleni", "Πρόσωπο", 40]]),
          appt("shared", "completed", "KATE", [["eleni", "Σάουνα", 10], ["anna", "Ολιστικό", 35]]),
        ],
      },
    });
    mountScreen(BonusReportView);
    await settle();
    byTestId("bonus-calendar-anna")!.click();
    await settle();
    await settle();
    const calendar = byTestId("staff-calendar")!;
    expect(calendar.textContent).toContain(el.bonus.calendar.title.replace("{name}", "ΑΝΝΑ"));
    // The month shows the service (what the bonus is about), not the client.
    const events = [...calendar.querySelectorAll(".fc-event")].map((e) => e.textContent!);
    expect(events).toHaveLength(2);
    expect(events.join()).toContain("Μασάζ"); // MARIA's
    expect(events.join()).toContain("Ολιστικό"); // KATE's, ΑΝΝΑ's line only
    expect(events.join()).not.toContain("Σάουνα"); // KATE's other line was ΕΛΕΝΗ's
    expect(events.join()).not.toContain("MARIA");
    expect(events.join()).not.toContain("Πρόσωπο"); // NIKI's, someone else's
    for (const view of ["timeGridWeek", "timeGridDay", "dayGridMonth"]) expect(calendar.querySelector(`.fc-${view}-button`)).not.toBeNull();
    // The week shows the service too, never the client.
    calendar.querySelector<HTMLElement>(".fc-timeGridWeek-button")!.click();
    await settle();
    const week = [...calendar.querySelectorAll(".fc-event")].map((e) => e.textContent!).join();
    expect(week).toContain("Ολιστικό");
    expect(week).not.toContain("KATE");
    calendar.querySelector<HTMLElement>(".fc-dayGridMonth-button")!.click();
    await settle();

    [...calendar.querySelectorAll<HTMLElement>(".fc-event")].find((e) => e.textContent!.includes("Ολιστικό"))!.click();
    await settle();
    const details = byTestId("staff-calendar-details")!.textContent!;
    expect(byTestId("staff-calendar-details")!.closest(".p-dialog")!.textContent).toContain("KATE"); // the client is in the details
    expect(details).toContain("Ολιστικό");
    expect(details).not.toContain("Σάουνα");
    expect(details).toContain("45,00"); // the booking's value
  });

  test("each day shows what it earned (hours and that day's products) and the title bar their sum", async () => {
    const day = (d: number) => new Date(now.getFullYear(), now.getMonth(), d, 12).toLocaleDateString("sv-SE");
    const anna = report.staff.find((x: any) => x.staff_id === "anna");
    const thisMonth = {
      ...report,
      staff: [{
        ...anna,
        days: [{ ...anna.days[0], date: day(1), bonus: 2.5 }, { ...anna.days[0], date: day(2), bonus: 3 }],
        products: [{ id: "p1", day: day(2), quantity: 1, total_price: 10, product_name: "Λάδι", client_name: null, percent: 10, bonus: 1 }],
      }],
    };
    saveLogin({ id: "u1", role: "admin", shop_id: "s1" });
    fakeServer({ "GET /api/v1/reports/bonus": { body: thisMonth }, "GET /api/v1/appointments": { body: [] } });
    mountScreen(BonusReportView);
    await settle();
    byTestId("bonus-calendar-anna")!.click();
    await settle();
    await settle();
    const calendar = byTestId("staff-calendar")!;
    const amounts = [...calendar.querySelectorAll('[data-testid="bonus-day-amount"]')].map((e) => e.textContent!.replace(/\s/g, " "));
    expect(amounts).toEqual(["2,50 €", "4,00 €"]); // the 2nd: €3 hours + €1 products
    expect(calendar.querySelector(".fc-bonusSum-button")!.textContent!.replace(/\s/g, " ")).toBe("Μπόνους: 6,50 €");
  });

  test("a past one left unconfirmed or confirmed shows; a cancelled one or one still to come doesn't", async () => {
    // The 15th: the 1st's bookings are past, the 20th's still to come.
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(now.getFullYear(), now.getMonth(), 15, 12, 0) });
    const on = (day: number, id: string, status: string, service: string) => ({
      ...appt(id, status, "X", [["anna", service, 30]]),
      services: [{ staff_id: "anna", service_name: service, charged: 30, price: 30, duration_minutes: 60, start_time: new Date(now.getFullYear(), now.getMonth(), day, 10, 0).toISOString(), hidden: null }],
    });
    saveLogin({ id: "u1", role: "admin", shop_id: "s1" });
    fakeServer({
      "GET /api/v1/reports/bonus": { body: report },
      "GET /api/v1/appointments": {
        body: [on(1, "left", "confirmed", "Περασμένο"), on(2, "gone", "cancelled", "Ακυρωμένο"), on(20, "later", "confirmed", "Επόμενο")],
      },
    });
    try {
      mountScreen(BonusReportView);
      await settle();
      byTestId("bonus-calendar-anna")!.click();
      await settle();
      await settle();
      const events = [...byTestId("staff-calendar")!.querySelectorAll(".fc-event")].map((e) => e.textContent!).join();
      expect(events).toContain("Περασμένο");
      expect(events).not.toContain("Ακυρωμένο");
      expect(events).not.toContain("Επόμενο");
    } finally {
      vi.useRealTimers();
    }
  });
});
