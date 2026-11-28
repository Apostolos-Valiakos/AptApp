// The Financials page's top clients: the top 20% of the period's clients by
// visits and by value, 10 per page, and one table with everyone in either
// list and their place in each. Each table exports in full to Excel. TC1–TC3.
import { beforeEach, describe, expect, test, vi } from "vitest";
import BookingInsights from "../../client/src/components/BookingInsights.vue";
import el from "../../client/src/i18n/locales/el";
import { fakeServer, mountScreen, saveLogin, settle } from "./helpers";

const saved = vi.hoisted(() => [] as { file: string; sheets: { name: string; rows: Record<string, unknown>[] }[] }[]);
vi.mock("../../client/src/utils/exportXlsx", () => ({
  exportXlsx: async (file: string, sheets: any[]) => {
    saved.push({ file, sheets });
  },
}));
beforeEach(() => {
  saved.length = 0;
});

// 60 clients came in the period: the top 20% is 12. Client n has n visits
// (most visits: 60, 59, …), and value 1000 − 10n (most value: 1, 2, …), so
// the two lists don't overlap until the middle and the combined table has 24.
const PERIOD_CLIENTS = 60;
const TOP = 12;
const client = (n: number) => ({
  id: `c${n}`,
  name: `ΠΕΛΑΤΗΣ ${n}`,
  phone: `69000000${String(n).padStart(2, "0")}`,
  visits: n,
  value: 1000 - 10 * n,
  rank_visits: PERIOD_CLIENTS - n + 1,
  rank_value: n,
});
const byVisits = Array.from({ length: TOP }, (_, i) => client(PERIOD_CLIENTS - i));
const byValue = Array.from({ length: TOP }, (_, i) => client(i + 1));
const insights = {
  averages: { bookings: 500, avg_value: 40, avg_services: 1, avg_lead_days: 3, same_day_pct: 10 },
  weekdays: [],
  heatmap: [],
  top_services: [],
  lapsed_regulars: [],
  period_clients: PERIOD_CLIENTS,
  top_count: TOP,
  top_clients_by_visits: byVisits,
  top_clients_by_value: byValue,
  top_clients: [...byValue, ...byVisits],
};

const open = async () => {
  saveLogin({ id: "u1", role: "admin", shop_id: "s1" });
  fakeServer();
  mountScreen(BookingInsights, { props: { insights, loading: false, period: "1 Νοε – 30 Νοε" } });
  await settle();
};
const section = (key: string) => document.querySelector<HTMLElement>(`[data-testid="top-clients-${key}"]`)!;
const rows = (key: string) => [...section(key).querySelectorAll("tbody tr")];

describe("TC1 the top 20% of the period's clients, 10 per page", () => {
  test("by visits and by value: the first 10 of 12, and the next page has the rest", async () => {
    await open();
    expect(rows("visits")).toHaveLength(10);
    expect(rows("visits")[0].textContent).toContain("ΠΕΛΑΤΗΣ 60");
    expect(rows("value")[0].textContent).toContain("ΠΕΛΑΤΗΣ 1");
    expect(section("visits").textContent).toContain(el.analytics.insights.topShare.replace("{clients}", "60").replace("{top}", "12"));
    section("visits").querySelector<HTMLElement>(".p-paginator-next")!.click();
    await settle();
    expect(rows("visits")).toHaveLength(2);
    expect(rows("visits")[1].textContent).toContain("ΠΕΛΑΤΗΣ 49");
  });
});

describe("TC2 both lists in one table", () => {
  test("everyone in either list, with their place by visits and by value", async () => {
    await open();
    expect(section("combined").textContent).toContain(el.analytics.insights.topCombined);
    expect(rows("combined")).toHaveLength(10);
    expect(rows("combined")[0].textContent).toContain("ΠΕΛΑΤΗΣ 1");
    expect(rows("combined")[0].textContent).toContain("#60");
    expect(rows("combined")[0].textContent).toContain("#1");
  });
});

describe("TC3 each table exports in full", () => {
  test("all 12 of a list, and all 24 of the combined table, not just the page shown", async () => {
    await open();
    document.querySelector<HTMLElement>('[data-testid="export-top-visits"]')!.click();
    await settle();
    expect(saved[0].sheets[0].rows).toHaveLength(TOP);
    expect(saved[0].sheets[0].rows[0]).toMatchObject({ "#": 1, [el.analytics.insights.client]: "ΠΕΛΑΤΗΣ 60", [el.analytics.insights.visits]: 60 });

    document.querySelector<HTMLElement>('[data-testid="export-top-combined"]')!.click();
    await settle();
    const combined = saved[1].sheets[0].rows;
    expect(combined).toHaveLength(2 * TOP);
    expect(combined[0]).toMatchObject({ [el.analytics.insights.rankVisits]: 60, [el.analytics.insights.rankValue]: 1 });
  });
});
