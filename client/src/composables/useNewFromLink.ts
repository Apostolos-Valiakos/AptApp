// The phone tab bar's + (components/phone/PhoneTabBar.vue) opens a page with
// ?new=1: the page opens its "new" form (a booking, a client, a product, a
// gift card) and drops the ?new=1, so going back or reloading doesn't open
// it again.
import { watch } from "vue";
import { useRoute, useRouter } from "vue-router";

export const NEW_QUERY = "new";

export const useNewFromLink = (open: () => unknown) => {
  const route = useRoute();
  const router = useRouter();
  watch(
    () => route.query[NEW_QUERY],
    (asked) => {
      if (asked === undefined) return;
      const { [NEW_QUERY]: _asked, ...rest } = route.query;
      router.replace({ query: rest });
      open();
    },
    { immediate: true },
  );
};
