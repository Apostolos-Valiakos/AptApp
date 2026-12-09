// WD8 (docs/redesign/WEB_REDESIGN_PLAN.md step 8): the login and sign-up on a
// computer, the same for everyone (no shop or design is known before signing
// in): a centred card on Pure's cream page with the PURE wordmark, a serif
// title and a pill button. The login gains EL · EN at the top right; it works
// as today otherwise (no greeting or remembered username on a computer, refusals
// as toasts: C1–C7 in loginView.spec.ts). Sign-up from an invitation gets the
// same card, its fields and checks unchanged. Phones keep their own (PH1).
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import LoginView from "../../client/src/views/LoginView.vue";
import SignupView from "../../client/src/views/SignupView.vue";
import { i18n } from "../../client/src/i18n";
import el from "../../client/src/i18n/locales/el";
import en from "../../client/src/i18n/locales/en";
import { blankRouter, fakeServer, mountScreen, settle } from "./helpers";

const $ = (sel: string) => document.querySelector<HTMLElement>(sel);
const text = (sel: string) => $(sel)?.textContent?.replace(/\s+/g, " ").trim();
let current: ReturnType<typeof mountScreen> | null = null;
const open = async (screen: any, url: string) => {
  const router = blankRouter([{ path: url.split("?")[0], component: screen }]);
  await router.push(url);
  current?.unmount();
  document.body.innerHTML = "";
  current = mountScreen(screen, { router });
  await settle();
  return router;
};

beforeEach(() => {
  vi.stubGlobal("innerWidth", 1440);
  localStorage.clear();
  i18n.global.locale.value = "el";
});
afterEach(() => {
  current = null;
  i18n.global.locale.value = "el";
  vi.stubGlobal("innerWidth", 1024);
});

describe("WD8 the computer's login", () => {
  test("the card with the wordmark, a serif title, the two fields and the pill button; no phone extras", async () => {
    await open(LoginView, "/login");
    expect($(".pure-login-card .pure-login-logo")).not.toBeNull();
    expect(text(".pure-login-title")).toBe(el.login.welcome);
    expect(document.querySelectorAll(".pure-login-card form input")).toHaveLength(2);
    expect(text(".pure-login-submit")).toBe(el.login.signIn);
    expect($("[data-testid=login-greeting]")).toBeNull();
    expect($("[data-testid=login-remembered]")).toBeNull();
  });

  test("EL · EN at the top right switches the language and keeps it", async () => {
    await open(LoginView, "/login");
    expect($("[data-testid=login-lang-el]")!.getAttribute("aria-pressed")).toBe("true");
    $("[data-testid=login-lang-en]")!.click();
    await settle();
    expect(text(".pure-login-title")).toBe(en.login.welcome);
    expect($("[data-testid=login-lang-en]")!.getAttribute("aria-pressed")).toBe("true");
    expect(localStorage.getItem("locale")).toBe("en");
  });

  test("the switch never sends the form", async () => {
    const server = fakeServer();
    await open(LoginView, "/login");
    $("[data-testid=login-lang-en]")!.click();
    $("[data-testid=login-lang-el]")!.click();
    await settle();
    expect(server.called("POST", "/api/v1/login")).toEqual([]);
  });
});

describe("WD8 signing up from an invitation on a computer", () => {
  test("the login's card: wordmark, serif title, the same fields and checks", async () => {
    await open(SignupView, "/signup?token=invite");
    expect($("[data-testid=computer-signup]")!.classList.contains("pure-login")).toBe(true);
    expect($("[data-testid=signup-logo]")).not.toBeNull();
    expect(text(".pure-login-title")).toBe(el.signup.title);
    expect(document.querySelectorAll(".pure-login-card .pure-login-input")).toHaveLength(2);
    expect($("[data-testid=password-rule]")).not.toBeNull();
    const button = $(".pure-login-card button[type=submit]") as HTMLButtonElement;
    expect(button.classList.contains("pure-login-submit")).toBe(true);
    // Nothing chosen yet: the button stays off, as before.
    expect(button.disabled).toBe(true);
  });

  test("a link without its invitation says so in the same card", async () => {
    await open(SignupView, "/signup");
    expect(text(".pure-login-card .pure-login-title")).toBe(el.signup.invalidLink);
  });

  test("one stylesheet for both, in Pure's brown and beige", () => {
    const css = fs.readFileSync(path.join(__dirname, "../../client/src/assets/pureLogin.css"), "utf8");
    expect(css).toMatch(/\.pure-login \{[^}]*--pure-bg: #f6f1ea;/);
    expect(css).toMatch(/\.pure-login-lang \{[^}]*right: 1\.25rem;/);
    for (const view of ["LoginView.vue", "SignupView.vue"]) {
      expect(fs.readFileSync(path.join(__dirname, `../../client/src/views/${view}`), "utf8")).toContain('import "../assets/pureLogin.css";');
    }
  });
});
