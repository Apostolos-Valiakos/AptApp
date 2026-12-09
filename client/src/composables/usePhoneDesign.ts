// Whether this screen is drawn in the phone design (docs/mobile/MOBILE_PLAN.md):
// a phone-width screen, unless the signed-in person chose the classic look
// for their phone (WEB_REDESIGN_PLAN.md step 9b), which shows the computer
// pages shrunk down as before the phone design. useIsPhone stays for what
// any narrow screen needs (the short paginator, fewer columns).
import { computed } from "vue";
import { useIsPhone } from "./useIsPhone";
import { useThemeStore } from "../stores/themes";

export const usePhoneDesign = () => {
  const isPhone = useIsPhone();
  const theme = useThemeStore();
  return computed(() => isPhone.value && !theme.phoneClassic);
};
