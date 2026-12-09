// WD7 (docs/redesign/WEB_REDESIGN_PLAN.md step 7): on a computer, in both
// designs, the settings page has one «Αποθήκευση αλλαγών» at its top for the
// form cards (personal details, the shop's contact details, the reply email,
// the calendar settings, online bookings, the AI assistant) and the shop's
// colour and menu position. Changes wait for it; it is on only when something
// changed and says how many cards did; a refused card keeps its changes and
// says so while the others are saved; leaving with changes asks first. Phones
// keep each card's own button (SP2 in settingsPage.spec.ts).
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { RouterView } from "vue-router";
import ProfileView from "../../client/src/views/profileView.vue";
import StaffScheduleView from "../../client/src/views/StaffScheduleView.vue";
import QrScannerView from "../../client/src/views/QrScannerView.vue";
import { WEB_DESIGN_CLASS, useThemeStore } from "../../client/src/stores/themes";
import el from "../../client/src/i18n/locales/el";
import { answerConfirm, blankRouter, errorToasts, fakeServer, mountScreen, pageText, saveLogin, settle, type Handler } from "./helpers";

const profile = {
  user_id: "u1",
  username: "maria",
  role: "admin",
  staff_id: "st1",
  staff_name: "Maria Papa",
  staff_email: "maria@example.invalid",
  staff_phone: "6900000000",
  shop_reply_email: "desk@example.invalid",
  shop_phone: "2410000000",
  shop_address: "Larisa",
  shop_website: "https://pure.example",
  slot_min_time: "08:00",
  slot_max_time: "21:00",
  show_weekends: false,
  reminder_hours_before: 12,
  self_booking_enabled: true,
};

beforeEach(() => vi.stubGlobal("innerWidth", 1440));
afterEach(() => {
  document.documentElement.classList.remove(WEB_DESIGN_CLASS);
  vi.stubGlobal("innerWidth", 1024);
});

const routesFor = (role: string, routes: Record<string, Handler>) => ({
  "GET /api/v1/profile": { body: { ...profile, role } },
  "GET /api/v1/shop": { body: { ai_assistant_enabled: false } },
  "GET /ai/documents": { body: [] },
  "GET /api/v1/contests": { body: [] },
  "GET /api/v1/broadcasts": { body: [] },
  "GET /api/v1/discount-codes": { body: [] },
  "GET /api/v1/discounts/usage": { body: [] },
  ...routes,
});

// The page inside a router, so leaving it can be tried.
const open = async (routes: Record<string, Handler> = {}, design: "new" | "classic" = "new", role = "admin") => {
  saveLogin({ id: "u1", role, shop_id: "s1" });
  const server = fakeServer(routesFor(role, routes));
  vi.spyOn(console, "error").mockImplementation(() => {});
  const router = blankRouter([{ path: "/settings", component: ProfileView }]);
  router.push("/settings");
  await router.isReady();
  mountScreen(RouterView, { router });
  useThemeStore().applyDesign(design);
  await settle();
  return { server, router };
};

const $ = (sel: string) => document.querySelector<HTMLElement>(sel);
const saveAll = () => $("[data-testid=settings-save-all]") as HTMLButtonElement;
const changes = () => $("[data-testid=settings-changes]")!.textContent!.trim();
const inputs = () => [...document.querySelectorAll<HTMLInputElement>("input:not([type=file]), textarea")];
const card = (title: string) => {
  const heading = [...document.querySelectorAll("h2, h3")].find((h) => h.textContent?.trim() === title);
  if (!heading) throw new Error(`no card "${title}"`);
  return heading.closest(".rounded-2xl") as HTMLElement;
};
const typeInto = async (current: string, next: string) => {
  const field = inputs().find((i) => i.value === current)!;
  field.value = next;
  field.dispatchEvent(new Event("input"));
  await settle();
};
const group = async (key: string) => {
  $(`[data-testid=profile-group-${key}]`)!.click();
  await settle();
};
const clickSave = async () => {
  saveAll().click();
  await settle();
};

describe("WD7 one save for the settings on a computer", () => {
  test("the cards have no save of their own; the page's is off until something changes", async () => {
    await open();
    expect(saveAll()).not.toBeNull();
    expect(saveAll().disabled).toBe(true);
    expect(changes()).toBe("Καμία αλλαγή");
    expect(card(el.profile.personalInfo.title).textContent).not.toContain(el.profile.personalInfo.saveChanges);
    await group("shop");
    for (const title of [el.profile.clinicInfo.title, el.profile.clinicSettings.title, el.profile.calendarSettings.title]) {
      expect([...card(title).querySelectorAll("button")].some((b) => b.textContent?.trim() === el.common.save), title).toBe(false);
    }
    await group("clients");
    expect($("[data-testid=save-rules]")).toBeNull();
  });

  test("the changed cards are counted and sent together, the others not at all", async () => {
    const { server } = await open({
      "PUT /api/v1/profile": { body: {} },
      "PUT /api/v1/shop/contact": { body: {} },
    });
    await typeInto("Papa", "Papadopoulou");
    expect(changes()).toBe("1 κάρτα έχει αλλαγές");
    await group("shop");
    await typeInto("Larisa", "Volos");
    expect(changes()).toBe("2 κάρτες έχουν αλλαγές");
    expect(saveAll().disabled).toBe(false);
    expect(server.called("PUT", "/api/v1/shop/contact")).toHaveLength(0);

    await clickSave();
    expect(server.called("PUT", "/api/v1/profile")[0].body).toEqual({ firstName: "Maria", lastName: "Papadopoulou", email: "maria@example.invalid", phone: "6900000000" });
    expect(server.called("PUT", "/api/v1/shop/contact")[0].body).toEqual({ phone: "2410000000", address: "Volos", website: "https://pure.example" });
    expect(server.called("PUT", "/api/v1/shop/calendar-settings")).toHaveLength(0);
    expect(server.called("PUT", "/api/v1/shop/reply-email")).toHaveLength(0);
    expect(pageText()).toContain(el.profile.saveAll.saved);
    expect(changes()).toBe("Καμία αλλαγή");
    expect(saveAll().disabled).toBe(true);
    // The profile card shows the new name.
    expect(pageText()).toContain("Maria Papadopoulou");
  });

  test("a change typed back to what it was is no change", async () => {
    await open();
    await typeInto("Papa", "Pap");
    expect(changes()).toBe("1 κάρτα έχει αλλαγές");
    await typeInto("Pap", "Papa");
    expect(changes()).toBe("Καμία αλλαγή");
  });

  test("a refused card keeps its changes and says so; the others are saved; the next save sends only it", async () => {
    let refuse = true;
    const { server } = await open({
      "PUT /api/v1/shop/contact": () => (refuse ? { status: 500, body: { error: "Άκυρο τηλέφωνο" } } : { body: {} }),
      "PUT /api/v1/shop/reply-email": { body: {} },
    });
    await group("shop");
    await typeInto("Larisa", "Volos");
    await typeInto("desk@example.invalid", "front@example.invalid");
    await clickSave();

    expect(server.called("PUT", "/api/v1/shop/reply-email")).toHaveLength(1);
    expect(errorToasts()).toBeGreaterThan(0);
    expect(pageText()).toContain(el.profile.clinicInfo.title);
    const contact = card(el.profile.clinicInfo.title);
    expect(contact.querySelector("[data-testid=card-save-error]")?.textContent).toContain("Άκυρο τηλέφωνο");
    expect(card(el.profile.clinicSettings.title).querySelector("[data-testid=card-save-error]")).toBeNull();
    expect(inputs().some((i) => i.value === "Volos")).toBe(true);
    expect(changes()).toBe("1 κάρτα έχει αλλαγές");

    refuse = false;
    await clickSave();
    expect(server.called("PUT", "/api/v1/shop/contact")).toHaveLength(2);
    expect(server.called("PUT", "/api/v1/shop/reply-email")).toHaveLength(1);
    expect(contact.querySelector("[data-testid=card-save-error]")).toBeNull();
    expect(changes()).toBe("Καμία αλλαγή");
  });

  test("the online-booking and AI switches wait for the save too", async () => {
    const { server } = await open({
      "PUT /api/v1/shop/self-booking": { body: {} },
      "PUT /api/v1/shop/ai-assistant": { body: {} },
      "PUT /api/v1/shop/portal-rules": { body: {} },
    });
    await group("clients");
    card(el.profile.selfBooking.title).querySelector<HTMLInputElement>("input")!.click();
    await settle();
    card(el.profile.aiAssistant.title).querySelector<HTMLInputElement>("input")!.click();
    await settle();
    expect(server.called("PUT", "/api/v1/shop/self-booking")).toHaveLength(0);
    expect(server.called("PUT", "/api/v1/shop/ai-assistant")).toHaveLength(0);
    expect(changes()).toBe("2 κάρτες έχουν αλλαγές");

    await clickSave();
    expect(server.called("PUT", "/api/v1/shop/self-booking")[0].body).toEqual({ self_booking_enabled: false });
    expect(server.called("PUT", "/api/v1/shop/ai-assistant")[0].body).toEqual({ ai_assistant_enabled: true });
    // The rules weren't touched, so they aren't sent.
    expect(server.called("PUT", "/api/v1/shop/portal-rules")).toHaveLength(0);
    expect(changes()).toBe("Καμία αλλαγή");
  });

  test("the shop's colour shows in the card's preview at once and is kept by the save", async () => {
    useThemeStore().primaryColor = "#8B6F4E";
    const { server } = await open({ "PUT /api/v1/shop/theme": { body: {} } });
    await group("shop");
    const blue = [...card(el.profile.branding.title).querySelectorAll<HTMLElement>("button")].find((b) => b.style.backgroundColor === "rgb(59, 130, 246)")!;
    blue.click();
    await settle();
    expect(useThemeStore().primaryColor).toBe("#8B6F4E");
    expect(server.called("PUT", "/api/v1/shop/theme")).toHaveLength(0);
    expect(($("[data-testid=preview-classic]")!.querySelector("[data-testid=preview-menu]") as HTMLElement).style.background).toContain("#3b82f6");
    expect(changes()).toBe("1 κάρτα έχει αλλαγές");

    await clickSave();
    expect(server.called("PUT", "/api/v1/shop/theme").map((c) => c.body)).toEqual([{ primaryColor: "#3b82f6" }]);
    expect(useThemeStore().primaryColor).toBe("#3b82f6");
    expect(changes()).toBe("Καμία αλλαγή");
  });

  test("leaving with changes asks first; staying keeps them, leaving drops them", async () => {
    const { router } = await open();
    await typeInto("Papa", "Pap");
    router.push("/calendar");
    await answerConfirm(false);
    expect(router.currentRoute.value.path).toBe("/settings");
    expect(inputs().some((i) => i.value === "Pap")).toBe(true);

    router.push("/calendar");
    await answerConfirm(true);
    expect(router.currentRoute.value.path).toBe("/calendar");
  });

  test("with nothing changed it leaves without asking; switching groups keeps the changes", async () => {
    const { router } = await open();
    await typeInto("Papa", "Pap");
    await group("shop");
    await group("account");
    expect(inputs().some((i) => i.value === "Pap")).toBe(true);
    expect(changes()).toBe("1 κάρτα έχει αλλαγές");
    await typeInto("Pap", "Papa");
    await router.push("/calendar");
    await settle();
    expect(router.currentRoute.value.path).toBe("/calendar");
    expect(document.querySelector(".p-confirmdialog")).toBeNull();
  });

  test("the same save in «Κλασική»", async () => {
    await open({}, "classic");
    expect(saveAll()).not.toBeNull();
  });

  test("none on a phone: each card keeps its own button", async () => {
    vi.stubGlobal("innerWidth", 390);
    await open({}, "classic");
    expect(saveAll()).toBeNull();
    expect(pageText()).toContain(el.profile.personalInfo.saveChanges);
  });
});

describe("WD7 the look of settings, the staff schedule and the QR scanner", () => {
  const css = fs.readFileSync(path.join(__dirname, "../../client/src/assets/web.css"), "utf8");

  test("settings: the title on the page, the groups in a card with the chosen one tinted, the cards with serif titles", async () => {
    await open();
    expect($("[data-w=settings-head] [data-w=list-title]")?.textContent?.trim()).toBe(el.profile.title);
    expect($("[data-w=settings-head] [data-testid=settings-save-all]")).not.toBeNull();
    expect($("[data-w=settings-nav] [aria-selected=true]")?.dataset.testid).toBe("profile-group-account");
    expect($("[data-w=settings-panels]")!.querySelector(".rounded-2xl.bg-white h3")).not.toBeNull();
    expect(css).toMatch(/\[data-w="settings-nav"\] \[role="tab"\]\[aria-selected="true"\] \{\s*background: var\(--w-acc-soft\);/);
    expect(css).toMatch(/\[data-w="settings-panels"\] \.rounded-2xl\.bg-white h3 \{\s*font-family: var\(--w-serif\);/);
    expect(css).toMatch(/\[data-w="settings-head"\] \{\s*background: var\(--w-bg\);/);
  });

  test("the staff schedule: a list's header with the week above the title; the grid in a white card", async () => {
    saveLogin({ id: "u1", role: "admin", shop_id: "s1" });
    fakeServer({
      "GET /api/v1/staff": { body: [] },
      "GET /api/v1/working-hours": { body: [] },
      "GET /api/v1/time-off": { body: [] },
      "GET /api/v1/shop-hours": { body: [] },
    });
    mountScreen(StaffScheduleView);
    useThemeStore().applyDesign("new");
    await settle();
    expect($("[data-w=list-head] [data-w=list-title]")?.textContent?.trim()).toBe(el.staffSchedule.title);
    expect($("[data-w=list-head] [data-w=list-count]")).not.toBeNull();
    expect($("[data-w=page-card] table")).not.toBeNull();
    expect(css).toMatch(/\.w-design \[data-w="page-card"\] \{\s*background: var\(--w-card\);/);
  });

  test("the QR scanner: its title in serif in a white card", async () => {
    saveLogin({ id: "u1", role: "frontdesk", shop_id: "s1" });
    fakeServer({});
    mountScreen(QrScannerView);
    useThemeStore().applyDesign("new");
    await settle();
    expect($("[data-w=page-card] [data-w=list-title]")?.textContent?.trim()).toBe(el.qrScanner.title);
    expect($("[data-w=page-card] [data-w=list-icon]")).not.toBeNull();
  });
});
