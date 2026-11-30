// Phones (design B, MOBILE_PLAN step 8): every dialog is a sheet from the
// bottom (assets/phone.css); dragging its header down closes it, as the
// handle suggests. One listener for the whole app: the dialog's own close
// button does the closing, so each dialog closes exactly as it always has.
import { PHONE_MAX_WIDTH } from "../composables/useIsPhone";

const CLOSE_AFTER = 80; // px dragged down

export const installPhoneSheetSwipe = (doc: Document = document) => {
  let start: { y: number; header: HTMLElement } | null = null;
  doc.addEventListener(
    "touchstart",
    (e) => {
      if (window.innerWidth >= PHONE_MAX_WIDTH || e.touches.length !== 1) return;
      const header = (e.target as HTMLElement | null)?.closest?.(".p-dialog:not(.fresha-dialog) .p-dialog-header") as HTMLElement | null;
      start = header ? { y: e.touches[0].clientY, header } : null;
    },
    { passive: true },
  );
  doc.addEventListener(
    "touchend",
    (e) => {
      if (!start) return;
      const dy = e.changedTouches[0].clientY - start.y;
      const close = start.header.closest(".p-dialog")?.querySelector<HTMLElement>(".p-dialog-close-button");
      start = null;
      if (dy > CLOSE_AFTER) close?.click();
    },
    { passive: true },
  );
};
