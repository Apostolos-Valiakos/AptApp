// The login on a phone (design B, docs/mobile/MOBILE_PLAN.md step 1): the
// PURE header with the form in a sheet, the last username remembered on the
// device (never the password), a greeting by the time of day, refusals shown
// in the sheet, EL / EN on the screen. Computers keep the card (C1–C7 in
// loginView.spec.ts). PH1.1–PH1.7.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import LoginView from "../../client/src/views/LoginView.vue";
import { i18n } from "../../client/src/i18n";
import el from "../../client/src/i18n/locales/el";
import en from "../../client/src/i18n/locales/en";
import { blankRouter, fakeServer, mountScreen, settle } from "./helpers";

let current: ReturnType<typeof mountScreen> | null = null;
const byId = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const open = async () => {
  const router = blankRouter([{ path: "/login", component: LoginView }]);
  await router.push("/login");
  current?.unmount();
  document.body.innerHTML = "";
  current = mountScreen(LoginView, { router });
  await settle();
  return { wrapper: current, router };
};
const type = async (input: HTMLInputElement, value: string) => {
  input.value = value;
  input.dispatchEvent(new Event("input"));
  await settle();
};
const fields = () => [...document.querySelectorAll<HTMLInputElement>('[data-testid="phone-login"] form input')];
const submit = async () => {
  document.querySelector<HTMLFormElement>('[data-testid="phone-login"] form')!.dispatchEvent(new Event("submit"));
  await settle();
};
const loginAnswers = (user: any) => ({ "POST /api/v1/login": { body: { token: "abc", user } } });
const at = (hour: number) => vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 10, 30, hour, 15) });

beforeEach(() => {
  vi.stubGlobal("innerWidth", 390);
  localStorage.clear();
  i18n.global.locale.value = "el";
});
afterEach(() => {
  vi.useRealTimers();
  current = null;
});

describe("PH1.1 the phone shows the sheet; a computer keeps the card", () => {
  test("390px: the phone login; 1024px: not", async () => {
    await open();
    expect(byId("phone-login")).not.toBeNull();
    vi.stubGlobal("innerWidth", 1024);
    await open();
    expect(byId("phone-login")).toBeNull();
    expect(document.querySelector(".pure-login-card")).not.toBeNull();
  });
});

describe("PH1.2 the greeting follows the time of day", () => {
  test.each([
    [9, el.login.greeting.morning],
    [15, el.login.greeting.afternoon],
    [21, el.login.greeting.evening],
  ])("at %i:15 → %s", async (hour, text) => {
    at(hour);
    await open();
    expect(byId("login-greeting")!.textContent!.trim()).toBe(text);
  });
});

describe("PH1.3 the username is remembered, never the password", () => {
  test("after a login with the switch on, the next visit greets by name and asks only the password", async () => {
    at(9);
    const server = fakeServer(loginAnswers({ id: "1", role: "frontdesk", display_name: "Μαρία Κωνσταντίνου" }));
    await open();
    const [user, pass] = fields();
    await type(user, "maria.k");
    await type(pass, "secret12");
    await submit();
    expect(server.called("POST", "/api/v1/login")[0].body).toEqual({ username: "maria.k", password: "secret12" });
    expect(localStorage.getItem("login.remembered")).not.toContain("secret12");

    await open();
    expect(byId("login-greeting")!.textContent!.trim()).toBe("Καλημέρα, Μαρία");
    expect(byId("login-remembered")!.textContent).toContain("maria.k");
    expect(fields()).toHaveLength(1); // the password only
    await type(fields()[0], "again99");
    await submit();
    expect(server.called("POST", "/api/v1/login")[1].body).toEqual({ username: "maria.k", password: "again99" });
  });

  test("a client's name in capitals is written as a name", async () => {
    at(9);
    fakeServer(loginAnswers({ id: "2", role: "client", display_name: "ΕΛΕΝΗ" }));
    await open();
    const [user, pass] = fields();
    await type(user, "eleni@example.com");
    await type(pass, "secret12");
    await submit();
    await open();
    expect(byId("login-greeting")!.textContent!.trim()).toBe("Καλημέρα, Ελενη");
  });

  test("with the switch off nothing is kept; «Αλλαγή» forgets the remembered one", async () => {
    fakeServer(loginAnswers({ id: "1", role: "admin", display_name: "Νίκος" }));
    await open();
    byId("login-remember")!.click();
    await settle();
    const [user, pass] = fields();
    await type(user, "nikos");
    await type(pass, "secret12");
    await submit();
    expect(localStorage.getItem("login.remembered")).toBeNull();

    localStorage.setItem("login.remembered", JSON.stringify({ username: "maria.k", name: "Μαρία" }));
    await open();
    byId("login-change-user")!.click();
    await settle();
    expect(byId("login-remembered")).toBeNull();
    expect(fields()).toHaveLength(2);
    expect(localStorage.getItem("login.remembered")).toBeNull();
  });
});

describe("PH1.4 a refusal is shown in the sheet, in the app's language", () => {
  test("wrong password: the message stays in the sheet (no toast) until the next try", async () => {
    fakeServer({ "POST /api/v1/login": { status: 401, body: { error: "Invalid credentials", code: "invalid_credentials" } } });
    const { router } = await open();
    const [user, pass] = fields();
    await type(user, "maria.k");
    await type(pass, "wrong");
    await submit();
    expect(router.currentRoute.value.path).toBe("/login");
    expect(byId("login-error")!.textContent!.trim()).toBe(el.login.invalidCredentials);
    expect(document.querySelector(".p-toast-message-error")).toBeNull();
  });
});

describe("PH1.5 EL / EN on the screen", () => {
  test("EN switches the language and keeps it", async () => {
    at(9);
    await open();
    byId("login-lang-en")!.click();
    await settle();
    expect(byId("login-greeting")!.textContent!.trim()).toBe(en.login.greeting.morning);
    expect(localStorage.getItem("locale")).toBe("en");
  });
});

describe("PH1.6 where a phone login leads, by role", () => {
  test.each([
    ["client", "/portal"],
    ["staff", "/app/scheduler"],
    ["frontdesk", "/app/scheduler"],
    ["owner", "/app/platform/shops"],
  ])("%s goes to %s", async (role, path) => {
    fakeServer(loginAnswers({ id: "1", role }));
    const { router } = await open();
    const [user, pass] = fields();
    await type(user, "someone");
    await type(pass, "secret12");
    await submit();
    expect(router.currentRoute.value.path).toBe(path);
  });
});

describe("PH1.7 the link back to the home page", () => {
  test("is there in the browser (the Android app's build has none)", async () => {
    await open();
    expect(byId("login-home")).not.toBeNull();
  });
});

describe("PH1.8 signing up from an invitation has the same look on a phone", () => {
  test("the PURE header over the form; a computer keeps its card", async () => {
    const SignupView = (await import("../../client/src/views/SignupView.vue")).default;
    const router = blankRouter([{ path: "/signup", component: SignupView }]);
    await router.push("/signup?token=invite");
    current?.unmount();
    current = mountScreen(SignupView, { router });
    await settle();
    expect(byId("phone-signup")).not.toBeNull();
    expect(document.querySelector('[data-testid="phone-signup"] form')).not.toBeNull();
  });
});
