// WD6 (docs/redesign/WEB_REDESIGN_PLAN.md step 6): Αναλυτικά in the new
// computer design. Every tile it has today stays (payments, expenses, net,
// debts, retention, cancellations, collected today), still opening its
// details; period chips load a whole period at once and «Επιλογή» shows the
// date fields. «Κλασική» keeps today's date bar.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import FinancialsView from "../../client/src/components/FinancialsView.vue";
import { WEB_DESIGN_CLASS, useThemeStore } from "../../client/src/stores/themes";
import { formatDate } from "../../client/src/utils/format";
import el from "../../client/src/i18n/locales/el";
import { fakeServer, mountScreen, saveLogin, settle } from "./helpers";

const $ = (sel: string) => document.querySelector<HTMLElement>(sel);
const text = (sel: string) => $(sel)?.textContent?.replace(/\s+/g, " ").trim();
const WEDNESDAY = new Date(2026, 11, 9, 10, 0);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: WEDNESDAY });
  vi.stubGlobal("innerWidth", 1440);
});
afterEach(() => {
  document.documentElement.classList.remove(WEB_DESIGN_CLASS);
  vi.useRealTimers();
  vi.stubGlobal("innerWidth", 1024);
});

const open = async (design: "new" | "classic") => {
  saveLogin({ id: "u1", role: "admin", shop_id: "s1" });
  const server = fakeServer({
    "GET /api/v1/reports/finances": { body: { total_payments: 1840, total_expenses: 300, net_profit: 1540, total_debt: 890, collected_today: 120 } },
    "GET /api/v1/reports/sales": { body: { details: [] } },
    "GET /api/v1/reports/staff": { body: [] },
    "GET /api/v1/reports/payments": { body: [] },
    "GET /api/v1/reports/appointments": { body: [] },
    "GET /api/v1/reports/analytics": { body: { retention_rate: 40, returning_clients: 4, new_clients: 6, cancellation_rate: 5, staff_utilization: [] } },
    "GET /api/v1/reports/insights": { body: null },
    "GET /api/v1/reports/service-summary": { body: [] },
    "GET /api/v1/reports/products": { body: null },
    "GET /api/v1/reports/product-usage": { body: null },
    "GET /api/v1/reports/gift-cards": { body: null },
    "GET /api/v1/reports/price-adjustments": { body: [] },
    "GET /api/v1/reports/deleted-appointments": { body: [] },
  });
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  mountScreen(FinancialsView);
  useThemeStore().applyDesign(design);
  await settle();
  return server;
};
const lastRange = (server: any) => {
  const url = new URL(server.called("GET", "/api/v1/reports/finances").pop().url, "http://x");
  return [new Date(url.searchParams.get("from")!), new Date(url.searchParams.get("to")!)];
};

describe("WD6 Αναλυτικά in the new design", () => {
  test("every tile of today stays, as a tile; debts in red", async () => {
    await open("new");
    for (const id of ["payments", "expenses", "net", "debts", "retention", "cancellations"]) {
      expect($(`[data-testid=tile-${id}][data-w=kpi-tile]`), id).not.toBeNull();
    }
    expect(text("[data-testid=tile-payments] [data-w=kpi-value]")).toBe("1.840,00 €");
    expect(text("[data-testid=tile-debts] [data-w=kpi-value]")).toBe("890,00 €");
    expect($("[data-testid=tile-debts]")!.dataset.wTone).toBe("bad");
  });

  test("the month is chosen at first, its dates above the title; no date fields", async () => {
    await open("new");
    expect($("[data-testid=period-month]")!.getAttribute("aria-pressed")).toBe("true");
    expect(text("[data-testid=analytics-period-label]")).toBe(
      `${formatDate(new Date(2026, 11, 1), "el", "short")} – ${formatDate(new Date(2026, 11, 31), "el", "short")}`,
    );
    expect($("[data-w=filter-bar]")).toBeNull();
  });

  test("a chip loads its whole period at once: the week from Monday to Sunday", async () => {
    const server = await open("new");
    $("[data-testid=period-week]")!.click();
    await settle();
    const [from, to] = lastRange(server);
    expect([from.getDate(), from.getHours()]).toEqual([7, 0]);
    expect([to.getDate(), to.getHours()]).toEqual([13, 23]);
    expect($("[data-testid=period-week]")!.getAttribute("aria-pressed")).toBe("true");
  });

  test("«Σήμερα» also shows the «collected today» tile", async () => {
    await open("new");
    $("[data-testid=period-today]")!.click();
    await settle();
    expect(text("[data-testid=tile-today] [data-w=kpi-value]")).toBe("120,00 €");
  });

  test("«Επιλογή» shows the date fields", async () => {
    await open("new");
    $("[data-testid=period-custom]")!.click();
    await settle();
    expect($("[data-w=filter-bar]")).not.toBeNull();
    expect($("[data-testid=period-custom]")!.getAttribute("aria-pressed")).toBe("true");
  });
});

describe("WD6 «Κλασική» unchanged", () => {
  test("today's date bar, no chips, no period line", async () => {
    await open("classic");
    expect($("[data-testid=period-chips]")).toBeNull();
    expect($("[data-testid=analytics-period-label]")).toBeNull();
    expect(text("[data-w=filter-bar]")).toContain(el.analytics.filter.title);
  });
});

// A chart is drawn on a canvas, which can't read CSS variables: the classic
// look's bars and lines came out black from "var(--p-primary-color)". Both
// looks give Chart.js a real colour, the shop's.
describe("WD6 chart colours", () => {
  const accentIn = async (design: "new" | "classic", colour: string) => {
    const { defineComponent, h } = await import("vue");
    const { useChartAccent } = await import("../../client/src/utils/chartColours");
    saveLogin({ id: "u1", role: "admin", shop_id: "s1" });
    const theme = useThemeStore();
    theme.primaryColor = colour;
    theme.applyDesign(design);
    let accent = "";
    const wrapper = mountScreen(defineComponent({ setup() { const a = useChartAccent(); return () => h("i", (accent = a.value)); } }));
    await settle();
    wrapper.unmount();
    return accent;
  };

  test("classic: the shop's colour, never a CSS variable", async () => {
    expect(await accentIn("classic", "#2f6f9f")).toBe("#2f6f9f");
  });
  test("new: the shop's colour as the new design's readable shade", async () => {
    const { webTokens } = await import("../../client/src/utils/webTokens");
    expect(await accentIn("new", "#2f6f9f")).toBe(webTokens("#2f6f9f").acc);
  });
});
