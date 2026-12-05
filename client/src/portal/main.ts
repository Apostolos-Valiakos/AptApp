// The Android app's entry (client/portal.html, `npm run build:portal`): one
// app for clients and staff (docs/mobile/ONE_APP_PLAN.md). Set up like the web
// entry (../main.ts) with the same router, each role landing on its own
// screens; the staff screens are separate downloads, fetched only when a staff
// login opens them. Pure's look from the first paint, whatever the role.
import { createApp, watch } from "vue";
import { installApiBase } from "../apiBase";

// There is no server behind the app's page: requests go to VITE_API_BASE_URL.
installApiBase();
import { createPinia } from "pinia";
import PrimeVue from "primevue/config";
import ToastService from "primevue/toastservice";
import ConfirmationService from "primevue/confirmationservice";
import Tooltip from "primevue/tooltip";
import "primeicons/primeicons.css";
import "../assets/tailwind.css";
// Design B (docs/mobile/MOBILE_PLAN.md step 11): the phone look's palette and building blocks.
import "../assets/phone.css";
import "@fontsource/noto-serif-display/300.css";
import App from "../App.vue";
import router from "../router";
import { initOfflineSync } from "../offline/queue";
import { installPhoneSheetSwipe } from "../utils/phoneSheetSwipe";
import { installSessionRecovery } from "../utils/sessionRecovery";
import { i18n, savedLocale, setLocale } from "../i18n";
import { elDatePickerNames } from "../i18n/datePicker";
import { portalPreset, PORTAL_PRIMARY } from "./theme/portalPreset";
import { setOutsidePortalPreset } from "./composables/usePortalTheme";
import { useDeepLinks } from "./native/useDeepLinks";
import { useNativeChrome } from "./native/useNativeChrome";
import { bridgeNetworkEvents } from "./native/useNetwork";
import { dropSession, restoreSession, saveSession } from "./native/useSecureSession";
import { useAuthStore } from "../stores/auth";

const start = async () => {
  // The app's language first: the fingerprint prompt below is in it.
  await setLocale(savedLocale).catch(() => {});
  // The login kept in secure storage back in place (after the fingerprint
  // when that's on), before any store reads it. A failed or cancelled unlock
  // leaves no login, so the app opens on the login page.
  await restoreSession();

  const app = createApp(App);
  app.use(createPinia());

  // Secure storage follows the login, whatever the role: kept on sign-in,
  // dropped when it ends (an expired session too). Logout also clears it.
  const auth = useAuthStore();
  // Signed in already (from before the app kept it): kept now. Not dropped
  // here when there's none: after a cancelled fingerprint it's still wanted.
  if (auth.token) void saveSession(auth.token, auth.user);
  watch(
    () => auth.token,
    (token) => void (token ? saveSession(token, auth.user) : dropSession()),
  );

  // The portal's look everywhere, the login page included: always Pure's
  // bronze, so there's no shop colour to wait for before the first screen.
  const preset = portalPreset();
  setOutsidePortalPreset(preset);

  app.use(router);
  // An expired session goes back to the login page.
  installSessionRecovery(router);
  app.use(i18n);
  app.use(ToastService);
  app.use(ConfirmationService);
  app.use(PrimeVue, {
    locale: { firstDayOfWeek: 1 },
    theme: { preset, options: { darkModeSelector: ".my-app-dark" } },
    ripple: true,
  });

  // Date pickers in the app's language, following it when it changes.
  const primevue = app.config.globalProperties.$primevue;
  const defaultLocale: any = { ...primevue.config.locale };
  watch(
    i18n.global.locale,
    (lang) => {
      primevue.config.locale = lang === "el" ? { ...defaultLocale, ...elDatePickerNames } : defaultLocale;
    },
    { immediate: true },
  );
  app.directive("tooltip", Tooltip);

  // App Links to /portal/* and Android's back button.
  useDeepLinks().install(router);
  // The staff screens' offline bookings (idle until a write needs it), and
  // their dialogs as sheets closed by a swipe down.
  initOfflineSync();
  void bridgeNetworkEvents();
  installPhoneSheetSwipe();
  app.mount("#app");

  // The status bar matching the page from the start, and the splash
  // screen gone once the first screen is drawn.
  const chrome = useNativeChrome();
  // Dark: every screen in the app starts with design B's dark header.
  chrome.applyTheme(true, PORTAL_PRIMARY);
  requestAnimationFrame(() => chrome.hideSplash());
};

start();
