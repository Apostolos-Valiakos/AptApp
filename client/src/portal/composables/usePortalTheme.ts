// Puts the portal's look on while the portal shell is open and takes it off
// when it closes: the portal preset (always Pure's bronze), always light
// (design B; the client's light / dark choice, N11, is gone). The staff app never runs this, so its own theme
// and its always-light screens are untouched.
import { onMounted, onUnmounted } from "vue";
import { usePreset } from "@primeuix/themes";
import { appPreset } from "../../theme/appPreset";
import { portalPreset, PORTAL_PRIMARY } from "../theme/portalPreset";
import { useNativeChrome } from "../native/useNativeChrome";

export const DARK_CLASS = "my-app-dark"; // PrimeVue's darkModeSelector (main.ts)

// The look outside the portal shell (login, signup): the staff app's on the
// web. The Android app holds nothing but the portal, so its entry
// (portal/main.ts) keeps the portal's look there too.
let outsidePreset: unknown = appPreset;
export const setOutsidePortalPreset = (preset: unknown) => {
  outsidePreset = preset;
};

export const usePortalTheme = () => {
  const chrome = useNativeChrome();
  // Design B (docs/mobile/MOBILE_PLAN.md step 11): always light; the dark
  // brand header gives the dark at the top, and the bar above it matches.
  const isDark = () => false;
  // The app's status bar (or the browser's theme-color): dark, like the header above the page.
  const applyChrome = () => chrome.applyTheme(true, PORTAL_PRIMARY);
  const applyScheme = () => {
    document.documentElement.classList.toggle(DARK_CLASS, isDark());
    applyChrome();
  };
  const applyPreset = () => {
    usePreset(portalPreset());
    applyChrome();
  };

  onMounted(() => {
    applyPreset();
    applyScheme();
  });
  onUnmounted(() => {
    document.documentElement.classList.remove(DARK_CLASS);
    usePreset(outsidePreset as any);
  });

  return { isDark };
};
