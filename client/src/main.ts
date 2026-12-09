import { createApp, watch, watchEffect } from "vue";
import { installApiBase } from "./apiBase";

// Server requests go to VITE_API_BASE_URL when a build sets it (see apiBase.ts).
installApiBase();
import { createPinia } from "pinia";
import PrimeVue from "primevue/config";
import App from "./App.vue";
import router from "./router";
import { installSessionRecovery } from "./utils/sessionRecovery";

// === PrimeVue v4 Theming ===
import { appPreset } from "./theme/appPreset";

// Core Styles
import "primeicons/primeicons.css";
import "./assets/tailwind.css";
// The phone design (design B): its palette and building blocks, and the serif
// font its titles use.
import "./assets/phone.css";
// The computer design (docs/redesign/WEB_REDESIGN_PLAN.md), for users who
// chose it.
import "./assets/web.css";
import "@fontsource/noto-serif-display/300.css";
import { installPhoneSheetSwipe } from "./utils/phoneSheetSwipe";
installPhoneSheetSwipe();

// Services
import ToastService from "primevue/toastservice";
import ConfirmationService from "primevue/confirmationservice";
import Tooltip from "primevue/tooltip";

// === COMPONENTS ===
// PrimeVue components aren't registered here: the build imports each one in
// the screens that use it (unplugin-vue-components, see vite.config.mjs), so
// the first download only carries what the first screen needs.
import { PHONE_CLASSIC_CLASS, useThemeStore } from "./stores/themes";
import { i18n, savedLocale, setLocale } from "./i18n";
import { elDatePickerNames } from "./i18n/datePicker";
import { initOfflineSync } from "./offline/queue";

declare const __APP_SW__: boolean; // set by vite.config.mjs

const initApp = async () => {
  const app = createApp(App);
  const pinia = createPinia();

  // 2. Install Pinia FIRST so we can use stores
  app.use(pinia);

  // 3. Use the store to fetch/apply theme before mounting
  // At most 3s: with a hung connection the app must still open (offline mode).
  const themeStore = useThemeStore();
  // The phone's classic look follows the signed-in person's choice.
  watchEffect(() => document.documentElement.classList.toggle(PHONE_CLASSIC_CLASS, themeStore.phoneClassic));
  await Promise.race([themeStore.fetchAndApplyTheme(), new Promise((r) => setTimeout(r, 3000))]);

  app.use(router);
  // Expired session → login page; stale build after a rebuild → reload.
  installSessionRecovery(router);
  app.use(i18n);
  app.use(ToastService);
  app.use(ConfirmationService);

  // Initialize PrimeVue with the dynamic v4 Theme Preset
  app.use(PrimeVue, {
    // Weeks start on Monday in every date picker.
    locale: { firstDayOfWeek: 1 },
    theme: {
      preset: appPreset,
      options: {
        darkModeSelector: ".my-app-dark",
      },
    },
    ripple: true,
  });

  // Date pickers show months and days in the app's language, and follow it
  // when it changes.
  const primevue = app.config.globalProperties.$primevue;
  const defaultLocale: any = { ...primevue.config.locale };
  watch(
    i18n.global.locale,
    (lang) => {
      primevue.config.locale = lang === "el" ? { ...defaultLocale, ...elDatePickerNames } : defaultLocale;
    },
    { immediate: true },
  );

  // Directives
  app.directive("tooltip", Tooltip);


  // Offline write queue: safe to init even when logged out, it just sits
  // idle with an empty queue until a booking/payment write actually needs it.
  initOfflineSync();
  // Keeps the staff app's files in the browser, so /app/* opens offline
  // (client/sw/app-sw.js; production builds only).
  if (__APP_SW__ && "serviceWorker" in navigator) {
    navigator.serviceWorker.register("/app-sw.js", { scope: "/app/" }).catch((err) => {
      console.warn("App service worker not registered", err);
    });
  }

  // The language chosen last time (English is loaded first; Greek if that fails).
  await setLocale(savedLocale).catch(() => {});

  // 6. Mount the app (Removes the index.html spinner)
  app.mount("#app");
};

// Execute the async start
initApp();
