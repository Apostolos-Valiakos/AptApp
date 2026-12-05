// The Android app (`npm run build:portal`): one app for clients and staff
// (docs/mobile/ONE_APP_PLAN.md), with the web app's router: each role lands on
// its own screens and can't open anyone else's; server requests go to the
// server's address. APP1–APP4.
// Changed (Dec 2026): the app held only the client portal and signed staff
// out (APP1, APP2 before).
import { describe, expect, test } from "vitest";
import { createMemoryHistory } from "vue-router";
import { createPinia, setActivePinia } from "pinia";
import { createAppRouter } from "../../client/src/router";
import { installApiBase, withApiBase, API_PREFIXES } from "../../client/src/apiBase";
import { useAuthStore } from "../../client/src/stores/auth";
import { fakeServer, saveLogin, settle } from "./helpers";

// The app's router, guard included, on a memory history.
const landOn = async (path: string) => {
  const router = createAppRouter(createMemoryHistory(), { native: true });
  await router.push(path).catch(() => {});
  await settle();
  return router.currentRoute.value;
};
const signIn = (role: string, extra: Record<string, unknown> = {}) => {
  localStorage.clear();
  if (role) saveLogin({ id: "u1", role, shop_id: "s1", ...extra });
  setActivePinia(createPinia());
  fakeServer();
};

describe("APP1 in the app each role lands on its own screens", () => {
  test.each([
    ["", "/login"],
    ["client", "/portal/home"],
    ["frontdesk", "/app/scheduler"],
    ["admin", "/app/scheduler"],
    ["staff", "/app/scheduler"],
    ["owner", "/app/platform/shops"],
  ])("%s: the app's start (and any unknown address) → %s", async (role, home) => {
    signIn(role, role === "client" ? { client_id: "cl1" } : {});
    expect((await landOn("/")).path).toBe(home);
    expect((await landOn("/somewhere/unknown")).path).toBe(home);
  });

  test("a client can't open a staff page; signed out, the portal asks to log in", async () => {
    signIn("client", { client_id: "cl1" });
    expect((await landOn("/app/scheduler")).path).toBe("/portal/home");
    expect((await landOn("/app/financials")).path).toBe("/portal/home");
    signIn("");
    expect((await landOn("/portal/bookings")).path).toBe("/login");
  });

  test("staff can't open the portal; a therapist only their day and profile", async () => {
    signIn("frontdesk");
    expect((await landOn("/portal/home")).path).toBe("/app/scheduler");
    expect((await landOn("/app/clients")).path).toBe("/app/clients");
    signIn("staff");
    expect((await landOn("/app/clients")).path).toBe("/app/scheduler");
    expect((await landOn("/app/profile")).path).toBe("/app/profile");
  });
});

// Step 2 (docs/mobile/ONE_APP_PLAN.md): a client's phone never downloads the
// staff frame, so the login and sign-up pages sit outside it.
describe("APP5 the login and sign-up pages are outside the staff frame", () => {
  test("only the staff pages are inside it", () => {
    const router = createAppRouter(createMemoryHistory(), { native: true });
    expect(router.resolve("/login").matched).toHaveLength(1);
    expect(router.resolve("/signup").matched).toHaveLength(1);
    expect(router.resolve("/app/scheduler").matched.length).toBeGreaterThan(1);
  });
});

describe("APP2 a staff login stays signed in to the app", () => {
  test("an admin's saved login is kept, on the calendar", async () => {
    signIn("admin");
    expect((await landOn("/app/scheduler")).path).toBe("/app/scheduler");
    expect(useAuthStore().isAuthenticated).toBe(true);
    expect(localStorage.getItem("token")).not.toBeNull();
  });
});

describe("APP3 the server's paths go to the production address", () => {
  const BASE = "https://purespabooking.gr";

  test("/api, /ai, /socket.io and /health are prefixed", () => {
    expect(API_PREFIXES).toEqual(["/api", "/ai", "/socket.io", "/health"]);
    expect(withApiBase("/api/v1/shop", BASE)).toBe(`${BASE}/api/v1/shop`);
    expect(withApiBase("/ai/chat", BASE)).toBe(`${BASE}/ai/chat`);
    expect(withApiBase("/socket.io/?EIO=4", BASE)).toBe(`${BASE}/socket.io/?EIO=4`);
    expect(withApiBase("/health", BASE)).toBe(`${BASE}/health`);
    expect(withApiBase("/api/v1/shop", `${BASE}/`)).toBe(`${BASE}/api/v1/shop`);
  });

  test("anything else is left alone: the app's files, look-alike paths, other sites", () => {
    for (const path of ["/assets/index.js", "/portal/home", "/apiary", "/aim/x", "/healthy", "https://maps.google.com/?q=x"]) {
      expect(withApiBase(path, BASE)).toBe(path);
    }
  });

  test("no address set (the web build): fetch is left as it is", async () => {
    const calls: any[] = [];
    const target: any = { fetch: (input: any) => (calls.push(input), Promise.resolve(new Response("{}"))) };
    const original = target.fetch;
    installApiBase("", target);
    expect(target.fetch).toBe(original);
    installApiBase(BASE, target);
    await target.fetch("/ai/chat");
    await target.fetch("/assets/x.js");
    expect(calls).toEqual([`${BASE}/ai/chat`, "/assets/x.js"]);
  });
});
