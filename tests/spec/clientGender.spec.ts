// A client's gender: required for a new client, at the front desk and when a
// client signs up from an invitation; a client from before can have it filled
// in from their card. GD1–GD3.
import { describe, expect, test, vi } from "vitest";
import { defineComponent, h } from "vue";
import ClientSelector from "../../client/src/components/ClientSelector.vue";
import SignupView from "../../client/src/views/SignupView.vue";
import el from "../../client/src/i18n/locales/el";
import { blankRouter, fakeServer, mountScreen, saveLogin, settle } from "./helpers";

const byTestId = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const type = async (testid: string, value: string) => {
  const input = document.querySelector<HTMLInputElement>(`[data-testid="${testid}"]`)!;
  input.value = value;
  input.dispatchEvent(new Event("input"));
  await settle();
};
const choose = async (label: string) => {
  [...document.querySelectorAll<HTMLElement>('[data-testid="gender-picker"] button')].find((b) => b.textContent!.includes(label))!.click();
  await settle();
};

describe("GD1 a new client from the booking dialog needs a gender", () => {
  test("not saved without one (the field says so); saved with the one chosen", async () => {
    saveLogin({ id: "u1", role: "frontdesk", shop_id: "s1" });
    const server = fakeServer({
      "GET /api/v1/clients/by-phone": { body: [] },
      "POST /api/v1/clients": { body: { success: true, client: { id: "c9", first_name: "ELENI", last_name: "PAPA", full_name: "ELENI PAPA", gender: "female" } } },
    });
    mountScreen(defineComponent({ render: () => h(ClientSelector, { onSelect: vi.fn() }) }));
    await settle();
    byTestId("client-new")!.click();
    await settle();
    await type("client-new-first", "Eleni");
    await type("client-new-last", "Papa");
    byTestId("client-new-save")!.click();
    await settle();
    expect(server.called("POST", "/api/v1/clients")).toHaveLength(0);
    expect(byTestId("gender-required")!.textContent).toContain(el.gender.required);
    await choose(el.gender.female);
    byTestId("client-new-save")!.click();
    await settle();
    expect(server.called("POST", "/api/v1/clients")[0].body.gender).toBe("female");
  });
});

describe("GD2 signing up from an invitation asks the client's gender", () => {
  test("can't be sent without it; sent with it", async () => {
    const router = blankRouter();
    await router.push("/signup?token=invite-token");
    const server = fakeServer({ "POST /api/v1/signup": { body: { success: true } } });
    mountScreen(SignupView, { router });
    await settle();
    const [pw, again] = [...document.querySelectorAll<HTMLInputElement>("form input")];
    for (const input of [pw, again]) {
      input.value = "abcdefg1";
      input.dispatchEvent(new Event("input"));
    }
    await settle();
    const submit = document.querySelector<HTMLButtonElement>("form button[type=submit]")!;
    expect(submit.disabled).toBe(true);
    await choose(el.gender.male);
    expect(submit.disabled).toBe(false);
    document.querySelector<HTMLFormElement>("form")!.dispatchEvent(new Event("submit"));
    await settle();
    expect(server.called("POST", "/api/v1/signup")[0].body).toMatchObject({ token: "invite-token", gender: "male" });
  });
});
