// Staff notifications on the staff pages (docs/mobile/ONE_APP_PLAN.md step 6):
// the bell with the unread count and its list, and the switches on the
// profile. The server's side is tests/server/staffNotifications.test.mjs.
// SNB1–SNB5.
import { beforeEach, describe, expect, test } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import { createMemoryHistory, createRouter } from "vue-router";
import { defineComponent, h } from "vue";
import StaffNotificationBell from "../../client/src/components/StaffNotificationBell.vue";
import PreferencesCard from "../../client/src/views/settings/PreferencesCard.vue";
import el from "../../client/src/i18n/locales/el";
import { fakeServer, mountScreen, saveLogin, settle } from "./helpers";

const item = (id: string, read = false, url: string | null = "/app/scheduler") => ({
  id, type: "booking_moved", title: `Αλλαγή ${id}`, body: "Ελένη: Τρί 10/3 11:00 → 12:00", url, read_at: read ? "2031-03-10T10:00:00Z" : null, created_at: "2031-03-10T09:00:00Z",
});
const signIn = (role: string) => {
  localStorage.clear();
  saveLogin({ id: "u1", role, shop_id: "s1" });
  setActivePinia(createPinia());
};
const router = () => createRouter({ history: createMemoryHistory(), routes: [{ path: "/:p(.*)*", component: { render: () => null } }] });
const byTestId = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const all = (id: string) => [...document.querySelectorAll<HTMLElement>(`[data-testid="${id}"]`)];

beforeEach(() => signIn("staff"));

describe("SNB1 the bell shows how many are unread, and lists them", () => {
  test("a tap marks one read and opens its page", async () => {
    const server = fakeServer({
      "GET /api/v1/staff-notifications": { body: { items: [item("n1"), item("n2", true)], unread_count: 1 } },
      "PUT /api/v1/staff-notifications/n1/read": { body: { success: true } },
    });
    const r = router();
    await r.push("/app/profile");
    mountScreen(StaffNotificationBell, { router: r });
    await settle();
    expect(byTestId("staff-bell-count")!.textContent).toBe("1");
    byTestId("staff-bell")!.click();
    await settle();
    expect(all("staff-bell-item").map((e) => e.textContent)).toEqual([expect.stringContaining("Αλλαγή n1"), expect.stringContaining("Αλλαγή n2")]);
    all("staff-bell-item")[0].click();
    await settle();
    expect(server.called("PUT", "/api/v1/staff-notifications/n1/read")).toHaveLength(1);
    expect(byTestId("staff-bell-count")).toBeNull();
    expect(r.currentRoute.value.path).toBe("/app/scheduler");
  });
});

describe("SNB2 «all read»", () => {
  test("clears the count and tells the server once", async () => {
    const server = fakeServer({
      "GET /api/v1/staff-notifications": { body: { items: [item("n1"), item("n2")], unread_count: 2 } },
      "PUT /api/v1/staff-notifications/read-all": { body: { success: true } },
    });
    mountScreen(StaffNotificationBell, { router: router() });
    await settle();
    byTestId("staff-bell")!.click();
    await settle();
    byTestId("staff-bell-read-all")!.click();
    await settle();
    expect(server.called("PUT", "/api/v1/staff-notifications/read-all")).toHaveLength(1);
    expect(byTestId("staff-bell-count")).toBeNull();
  });
});

describe("SNB3 a new one shows without reloading the page", () => {
  test("the live event reloads the list", async () => {
    let unread = 0;
    fakeServer({ "GET /api/v1/staff-notifications": () => ({ body: { items: unread ? [item("n9")] : [], unread_count: unread } }) });
    mountScreen(StaffNotificationBell, { router: router() });
    await settle();
    expect(byTestId("staff-bell-count")).toBeNull();
    unread = 1;
    window.dispatchEvent(new CustomEvent("staff-notifications-changed"));
    await settle();
    expect(byTestId("staff-bell-count")!.textContent).toBe("1");
  });
});

describe("SNB4 no bell where there's nothing to get", () => {
  test.each(["owner", "client"])("%s", async (role) => {
    signIn(role);
    fakeServer();
    mountScreen(StaffNotificationBell, { router: router() });
    await settle();
    expect(byTestId("staff-bell")).toBeNull();
  });
});

describe("SNB5 the profile's switches", () => {
  const Card = defineComponent({ render: () => h(PreferencesCard) });

  test("one per kind of the role; switching one off is saved", async () => {
    const server = fakeServer({
      "GET /api/v1/staff-notifications/settings": { body: { kinds: ["booking_moved", "booking_cancelled", "client_arrived"], off: [] } },
      "PUT /api/v1/staff-notifications/settings": { body: { success: true } },
    });
    mountScreen(Card, { router: router() });
    await settle();
    const labels = [...document.querySelectorAll('[data-testid="staff-notification-settings"] label')].map((l) => l.textContent);
    expect(labels).toEqual([el.staffNotifications.kinds.booking_moved, el.staffNotifications.kinds.booking_cancelled, el.staffNotifications.kinds.client_arrived]);
    document.querySelector<HTMLInputElement>("#notify-booking_cancelled")!.click();
    await settle();
    expect(server.called("PUT", "/api/v1/staff-notifications/settings")[0].body).toEqual({ off: ["booking_cancelled"] });
    expect(document.querySelector<HTMLInputElement>("#notify-booking_cancelled")!.checked).toBe(false);
  });

  test("a change the server refuses goes back, with a message", async () => {
    fakeServer({
      "GET /api/v1/staff-notifications/settings": { body: { kinds: ["chat_message"], off: [] } },
      "PUT /api/v1/staff-notifications/settings": { status: 500, body: { error: "down" } },
    });
    mountScreen(Card, { router: router() });
    await settle();
    document.querySelector<HTMLInputElement>("#notify-chat_message")!.click();
    await settle();
    expect(document.querySelector<HTMLInputElement>("#notify-chat_message")!.checked).toBe(true);
    expect(document.body.textContent).toContain(el.staffNotifications.saveFailed);
  });
});
