// Dialogs on a phone are sheets from the bottom (design B,
// docs/mobile/MOBILE_PLAN.md step 8); dragging a sheet's header down closes
// it through the dialog's own close button. PH8.1.
import { beforeEach, describe, expect, test, vi } from "vitest";
import { installPhoneSheetSwipe } from "../../client/src/utils/phoneSheetSwipe";

installPhoneSheetSwipe();

const sheet = (extraClass = "") => {
  document.body.innerHTML = `
    <div class="p-dialog ${extraClass}">
      <div class="p-dialog-header"><span class="p-dialog-title">Νέος πελάτης</span><button class="p-dialog-close-button"></button></div>
      <div class="p-dialog-content">…</div>
    </div>`;
  const close = vi.fn();
  document.querySelector(".p-dialog-close-button")!.addEventListener("click", close);
  return { header: document.querySelector<HTMLElement>(".p-dialog-header")!, close };
};
const drag = (on: HTMLElement, from: number, to: number) => {
  const start = new Event("touchstart", { bubbles: true }) as any;
  start.touches = [{ clientY: from }];
  on.dispatchEvent(start);
  const end = new Event("touchend", { bubbles: true }) as any;
  end.changedTouches = [{ clientY: to }];
  on.dispatchEvent(end);
};

beforeEach(() => vi.stubGlobal("innerWidth", 390));

describe("PH8.1 dragging a sheet's header down closes it", () => {
  test("far enough closes; a small drag doesn't", () => {
    const { header, close } = sheet();
    drag(header, 100, 140);
    expect(close).not.toHaveBeenCalled();
    drag(header, 100, 220);
    expect(close).toHaveBeenCalledTimes(1);
  });

  test("not the booking dialog (it fills the screen), and not on a computer", () => {
    let s = sheet("fresha-dialog");
    drag(s.header, 100, 300);
    expect(s.close).not.toHaveBeenCalled();
    vi.stubGlobal("innerWidth", 1280);
    s = sheet();
    drag(s.header, 100, 300);
    expect(s.close).not.toHaveBeenCalled();
  });
});
