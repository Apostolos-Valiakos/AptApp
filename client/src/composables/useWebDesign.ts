// Whether this screen is drawn in the new computer design
// (docs/redesign/WEB_REDESIGN_PLAN.md): the user chose it on their profile,
// the screen is a computer (phones have their own design) and this isn't a
// client's portal. Screens switch their new look on this, so «Κλασική» stays
// exactly as it was.
import { computed } from "vue";
import { useIsPhone } from "./useIsPhone";
import { useThemeStore } from "../stores/themes";
import { useAuthStore } from "../stores/auth";

export const useWebDesign = () => {
  const isPhone = useIsPhone();
  const theme = useThemeStore();
  const auth = useAuthStore();
  return computed(() => !isPhone.value && theme.design === "new" && !auth.isClient);
};
