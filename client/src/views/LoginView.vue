<template>
  <!-- Phones (design B, docs/mobile/MOBILE_PLAN.md step 1): the PURE header
       over the whole top, the form in a sheet from the bottom, within thumb
       reach. Computers keep the card below. -->
  <div v-if="isPhone" class="ph-login" :class="{ 'ph-login-kb': keyboardOpen }" data-testid="phone-login">
    <header class="ph-login-head ph-header-bg">
      <a v-if="!isAppBuild" :href="homeUrl" class="ph-login-back" data-testid="login-home">
        <i class="pi pi-arrow-left text-[11px]"></i>{{ t("login.backHome") }}
      </a>
      <div class="ph-login-lang" role="group" :aria-label="t('nav.language')">
        <button
          v-for="l in ['el', 'en']"
          :key="l"
          type="button"
          :aria-pressed="locale === l"
          :data-testid="'login-lang-' + l"
          @click="chooseLanguage(l)"
        >{{ l.toUpperCase() }}</button>
      </div>
      <div class="ph-login-brand">
        <a :href="isAppBuild ? undefined : homeUrl" class="ph-login-word" aria-label="Pure Massage & Spa Experience"></a>
        <span class="ph-login-tag">Massage &amp; Spa Experience</span>
      </div>
    </header>

    <section class="ph-login-sheet">
      <div class="ph-login-handle"></div>
      <div class="ph-label ph-login-eyebrow">{{ t("login.eyebrow") }}</div>
      <h1 class="ph-serif ph-login-greet" data-testid="login-greeting">
        {{ remembered?.name ? t("login.greeting." + greeting + "Name", { name: remembered.name }) : t("login.greeting." + greeting) }}
      </h1>
      <p class="ph-login-sub">{{ remembered ? t("login.subtitleKnown") : t("login.subtitle") }}</p>

      <div v-if="staffSignedOut" class="ph-login-note" data-testid="login-staff-app">
        <p>{{ t("login.staffApp") }}</p>
        <a :href="webAppUrl" target="_blank" rel="noopener" data-testid="login-open-web-app">{{ t("login.openWebApp") }} <i class="pi pi-external-link text-xs"></i></a>
      </div>
      <!-- Why the last attempt was refused; stays until the next one. -->
      <div v-if="errorCode" class="ph-login-error" role="alert" data-testid="login-error">
        <i class="pi pi-exclamation-circle mt-0.5"></i><span>{{ t(LOGIN_ERRORS[errorCode] || "login.errors.unknown") }}</span>
      </div>

      <form class="ph-login-form" @submit.prevent="login">
        <div v-if="remembered" class="ph-login-who" data-testid="login-remembered">
          <span class="ph-login-avatar">{{ initials }}</span>
          <span class="min-w-0 flex-1"><b class="block truncate">{{ remembered.username }}</b></span>
          <button type="button" class="ph-login-change" data-testid="login-change-user" @click="changeUser">{{ t("login.changeUser") }}</button>
        </div>
        <label v-else class="ph-login-field" :class="{ bad: errorCode === 'invalid_credentials' }">
          <i class="pi pi-user"></i>
          <input v-model="username" type="text" required autocomplete="username" autocapitalize="none" :placeholder="t('login.username')" :aria-label="t('login.username')" />
        </label>
        <label class="ph-login-field" :class="{ bad: errorCode === 'invalid_credentials' }">
          <i class="pi pi-lock"></i>
          <input
            v-model="password"
            :type="showPassword ? 'text' : 'password'"
            required
            autocomplete="current-password"
            :placeholder="t('login.password')"
            :aria-label="t('login.password')"
          />
          <button type="button" class="ph-login-eye" :aria-label="t('login.showPassword')" @click="showPassword = !showPassword">
            <i :class="showPassword ? 'pi pi-eye-slash' : 'pi pi-eye'"></i>
          </button>
        </label>
        <button v-if="!remembered" type="button" class="ph-login-remember" role="switch" :aria-checked="rememberMe" data-testid="login-remember" @click="rememberMe = !rememberMe">
          <span>{{ t("login.remember") }}</span><span class="ph-login-switch" :class="{ on: rememberMe }"></span>
        </button>
        <button type="submit" class="ph-btn w-full" :disabled="loading" data-testid="login-submit">
          <i v-if="loading" class="pi pi-spin pi-spinner text-sm"></i>
          {{ loading ? t("login.signingIn") : t("login.signIn") }}
          <i v-if="!loading" class="pi pi-arrow-right text-xs"></i>
        </button>
      </form>
    </section>
  </div>

  <div v-else class="pure-login">
    <!-- The Android app has no home page to go back to. -->
    <a v-if="!isAppBuild" :href="homeUrl" class="pure-login-back">
      <i class="pi pi-arrow-left text-xs"></i>
      {{ t("login.backHome") }}
    </a>

    <div class="pure-login-card">
      <a :href="isAppBuild ? undefined : homeUrl" class="pure-login-logo" aria-label="Pure Massage & Spa Experience"></a>
      <h1 class="pure-login-title">{{ t("login.welcome") }}</h1>
      <p class="pure-login-subtitle">{{ t("login.subtitle") }}</p>

      <!-- A staff account signed in to the Android app, which holds only the
           client portal (portal/router.ts): signed out, sent to the web app. -->
      <div v-if="staffSignedOut" class="mb-5 rounded-xl border border-[#eadfd2] bg-[#f6f1ea] p-4 text-sm text-[#2a211b]" data-testid="login-staff-app">
        <p>{{ t("login.staffApp") }}</p>
        <a :href="webAppUrl" target="_blank" rel="noopener" class="mt-2 inline-flex items-center gap-2 font-semibold text-[#8B6F4E]" data-testid="login-open-web-app">
          {{ t("login.openWebApp") }} <i class="pi pi-external-link text-xs"></i>
        </a>
      </div>

      <form @submit.prevent="login" class="space-y-5">
        <div class="flex flex-col gap-1.5">
          <label class="pure-login-label">{{ t("login.username") }}</label>
          <InputText v-model="username" type="text" required autocomplete="username" class="w-full pure-login-input" />
        </div>

        <div class="flex flex-col gap-1.5">
          <label class="pure-login-label">{{ t("login.password") }}</label>
          <div class="relative">
            <InputText
              v-model="password"
              :type="showPassword ? 'text' : 'password'"
              required
              autocomplete="current-password"
              placeholder="••••••••"
              class="w-full pr-10 pure-login-input"
            />
            <button
              type="button"
              tabindex="-1"
              class="absolute inset-y-0 right-0 px-3 flex items-center text-[#8f7462] hover:text-[#2a211b] transition-colors"
              @click="showPassword = !showPassword"
            >
              <i :class="showPassword ? 'pi pi-eye-slash' : 'pi pi-eye'" class="text-sm"></i>
            </button>
          </div>
        </div>

        <button type="submit" class="pure-login-submit" :disabled="loading">
          <i v-if="loading" class="pi pi-spin pi-spinner text-sm"></i>
          {{ t("login.signIn") }}
        </button>
      </form>
    </div>
  </div>
</template>

<script setup lang="ts">
import { setLocale } from "../i18n";
import { ref, computed, onMounted, onBeforeUnmount } from "vue";
import "@fontsource/noto-serif-display/300.css";
import { useI18n } from "vue-i18n";
import { useAuthStore } from "../stores/auth";
import { useRoute, useRouter } from "vue-router";
import { useThemeStore } from "../stores/themes";
import { useToast } from "primevue/usetoast";
import { useIsPhone } from "../composables/useIsPhone";
import { forgetRememberedLogin, greetingKey, greetingName, readRememberedLogin, saveRememberedLogin } from "../utils/rememberedLogin";

const { t, locale } = useI18n();
const isPhone = useIsPhone();

// Why a login was refused (the server's or the store's code), in the app's language.
const LOGIN_ERRORS: Record<string, string> = {
  invalid_credentials: "login.invalidCredentials",
  shop_inactive: "login.errors.shopInactive",
  account_deactivated: "login.errors.accountDeactivated",
  too_many_attempts: "login.errors.tooManyAttempts",
  network: "login.errors.network",
};

const username = ref("");
const password = ref("");
const loading = ref(false);
const showPassword = ref(false);
const authStore = useAuthStore();
const router = useRouter();
const route = useRoute();
const themeStore = useThemeStore();
const toast = useToast();

// Phones: the last username on this device (never the password), whether to
// keep it, and why the last attempt was refused (shown in the sheet).
const remembered = ref(readRememberedLogin());
const rememberMe = ref(true);
const errorCode = ref<string | null>(null);
const greeting = greetingKey(new Date().getHours());
const initials = computed(() => (remembered.value?.name || remembered.value?.username || "?").slice(0, 2).toLocaleUpperCase("el"));
const changeUser = () => {
  forgetRememberedLogin();
  remembered.value = null;
  username.value = "";
  errorCode.value = null;
};
const chooseLanguage = (lang: string) => {
  setLocale(lang);
  try {
    localStorage.setItem("locale", lang);
  } catch {
    // this visit only
  }
};

// The on-screen keyboard takes the lower half: the header shrinks to a band
// so the fields and the button stay in view.
const keyboardOpen = ref(false);
const onViewport = () => {
  const vv = window.visualViewport;
  keyboardOpen.value = !!vv && vv.height < window.innerHeight * 0.75;
};

// Sent here after the server refused an expired or revoked session
// (see utils/sessionRecovery.ts).
// Back to the public home page (its own server in development).
const homeUrl = (import.meta.env.VITE_LANDING_URL as string | undefined) || "/";
// The Android app's build (vite --mode portal).
const isAppBuild = import.meta.env.MODE === "portal";
// The staff web app, opened in the phone's browser from the app.
const webAppUrl = `${(import.meta.env.VITE_API_BASE_URL as string | undefined) || window.location.origin}/login`;
const staffSignedOut = ref(!!route.query.staffApp);

// Open in the language the visitor picked on the home page: passed as ?lang=
// (different ports in development) or read from the page's own setting
// (same address in production).
const applyHomePageLanguage = () => {
  let lang = typeof route.query.lang === "string" ? route.query.lang : null;
  if (!lang) {
    try {
      lang = localStorage.getItem("pure-lang");
    } catch {
      lang = null;
    }
  }
  if (lang === "el" || lang === "en") {
    setLocale(lang);
    try {
      localStorage.setItem("locale", lang);
    } catch {
      // keep it for this visit only
    }
  }
};

onMounted(() => {
  applyHomePageLanguage();
  if (route.query.expired) {
    toast.add({ severity: "warn", summary: t("login.sessionExpired"), life: 6000 });
  }
  if (route.query.expired || route.query.lang || route.query.staffApp) router.replace({ path: "/login" });
  window.visualViewport?.addEventListener("resize", onViewport);
});
onBeforeUnmount(() => window.visualViewport?.removeEventListener("resize", onViewport));

const login = async () => {
  loading.value = true;
  errorCode.value = null;
  // A remembered username is sent without being typed.
  const name = isPhone.value && remembered.value ? remembered.value.username : username.value;
  try {
    const result = await authStore.login(name, password.value);

    if (authStore.isAuthenticated) {
      if (isPhone.value) {
        if (remembered.value || rememberMe.value) {
          saveRememberedLogin({ username: name, name: greetingName((authStore.user as any)?.display_name) });
        } else {
          forgetRememberedLogin();
        }
      }
      await themeStore.fetchAndApplyTheme();

      if (authStore.user?.role === "client") {
        router.push("/portal");
      } else if (authStore.isOwner) {
        router.push("/app/platform/shops");
      } else {
        router.push("/app/scheduler");
      }
    } else if (isPhone.value) {
      errorCode.value = result.code || "unknown";
    } else {
      toast.add({ severity: "error", summary: t('login.loginFailed'), detail: t(LOGIN_ERRORS[result.code] || "login.errors.unknown"), life: 4000 });
    }
  } finally {
    loading.value = false;
  }
};
</script>

<style scoped>
.pure-login {
  --pure-bg: #f6f1ea;
  --pure-card: #fffdf9;
  --pure-line: #eadfd2;
  --pure-ink: #2a211b;
  --pure-muted: #8f7462;
  min-height: 100vh;
  min-height: 100dvh;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 4.5rem 16px 2rem;
  background: var(--pure-bg);
  color: var(--pure-ink);
  position: relative;
}
.pure-login-back {
  position: absolute;
  top: 1.25rem;
  left: 1.25rem;
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.6rem 1.1rem;
  border-radius: 999px;
  background: var(--pure-line);
  color: var(--pure-ink);
  font-size: 0.8rem;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  text-decoration: none;
  transition: background-color 0.3s;
}
.pure-login-back:hover {
  background: #e0d2c2;
}
.pure-login-card {
  width: 100%;
  max-width: 26rem;
  background: var(--pure-card);
  border: 1px solid var(--pure-line);
  border-radius: 1.5rem;
  padding: 2.5rem 2rem;
  box-shadow: 0 20px 50px -30px rgba(42, 33, 27, 0.35);
}
.pure-login-logo {
  display: block;
  width: 7.5rem;
  aspect-ratio: 600 / 209;
  margin: 0 auto 1.75rem;
  background-color: var(--pure-ink);
  -webkit-mask: url("../assets/brand/pure-word.png") center / contain no-repeat;
  mask: url("../assets/brand/pure-word.png") center / contain no-repeat;
}
.pure-login-title {
  font-family: "Noto Serif Display", Georgia, serif;
  font-weight: 300;
  font-size: 2rem;
  line-height: 1.15;
  text-align: center;
}
.pure-login-subtitle {
  margin: 0.5rem 0 2rem;
  text-align: center;
  font-size: 0.9rem;
  color: var(--pure-muted);
}
.pure-login-label {
  font-size: 0.75rem;
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--pure-muted);
}
.pure-login :deep(.pure-login-input) {
  background: var(--pure-bg);
  border-color: var(--pure-line);
  color: var(--pure-ink);
  border-radius: 0.75rem;
  padding-top: 0.7rem;
  padding-bottom: 0.7rem;
}
.pure-login :deep(.pure-login-input:enabled:focus) {
  border-color: var(--pure-muted);
  box-shadow: 0 0 0 3px rgba(143, 116, 98, 0.18);
}
.pure-login-submit {
  width: 100%;
  margin-top: 0.75rem;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  height: 3.1rem;
  border-radius: 999px;
  background: var(--pure-ink);
  color: var(--pure-card);
  font-size: 0.85rem;
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  transition: background-color 0.3s, opacity 0.3s;
}
.pure-login-submit:hover:not(:disabled) {
  background: #3d3028;
}
.pure-login-submit:disabled {
  opacity: 0.7;
}

/* ---------- Phones (design B) ---------- */
.ph-login {
  position: relative;
  /* Keeps the sheet's top margin inside: otherwise it collapses through and
     pushes the whole page, header included, down. */
  display: flow-root;
  min-height: 100vh;
  min-height: 100dvh;
  background: var(--ph-card);
  color: var(--ph-ink);
}
.ph-login-head {
  position: absolute;
  inset: 0 0 auto 0;
  height: 46dvh;
  overflow: hidden;
  transition: height 0.3s ease;
}
.ph-login-back,
.ph-login-lang {
  position: absolute;
  top: calc(var(--ph-safe-top) + 14px);
  z-index: 1;
  border-radius: 999px;
  background: rgba(246, 241, 234, 0.12);
  border: 1px solid rgba(246, 241, 234, 0.16);
}
.ph-login-back {
  left: 16px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 36px;
  padding: 0 14px 0 11px;
  color: var(--ph-cream);
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}
.ph-login-lang {
  right: 16px;
  display: flex;
  padding: 3px;
}
.ph-login-lang button {
  min-width: 40px;
  min-height: 30px;
  border-radius: 999px;
  font-size: 11.5px;
  font-weight: 600;
  letter-spacing: 0.08em;
  color: rgba(246, 241, 234, 0.7);
}
.ph-login-lang button[aria-pressed="true"] {
  background: var(--ph-cream);
  color: var(--ph-ink);
}
.ph-login-brand {
  position: absolute;
  inset: calc(var(--ph-safe-top) + 40px) 0 34px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  transition: all 0.3s ease;
}
.ph-login-word {
  width: 150px;
  aspect-ratio: 600 / 209;
  background-color: var(--ph-cream);
  -webkit-mask: url("../assets/brand/pure-word.png") center / contain no-repeat;
  mask: url("../assets/brand/pure-word.png") center / contain no-repeat;
  transition: width 0.3s ease;
}
.ph-login-tag {
  font-size: 10.5px;
  letter-spacing: 0.32em;
  text-transform: uppercase;
  color: rgba(246, 241, 234, 0.6);
}
.ph-login-sheet {
  position: relative;
  margin-top: calc(46dvh - 30px);
  min-height: calc(54dvh + 30px);
  background: var(--ph-card);
  border-radius: 30px 30px 0 0;
  padding: 12px 24px calc(var(--ph-safe-bottom) + 26px);
  box-shadow: 0 -12px 30px -18px rgba(0, 0, 0, 0.4);
  transition: margin-top 0.3s ease;
}
.ph-login-handle {
  width: 38px;
  height: 4px;
  border-radius: 4px;
  background: #e4d8ca;
  margin: 0 auto 18px;
}
.ph-login-eyebrow::before {
  content: "";
  display: inline-block;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--ph-accent);
  margin-right: 8px;
  vertical-align: middle;
}
.ph-login-greet {
  font-size: 32px;
  line-height: 1.1;
  margin: 8px 0 4px;
}
.ph-login-sub {
  color: var(--ph-muted);
  font-size: 14px;
  margin: 0 0 18px;
}
.ph-login-note,
.ph-login-error {
  border-radius: 14px;
  padding: 11px 14px;
  font-size: 13.5px;
  line-height: 1.4;
  margin-bottom: 14px;
}
.ph-login-note {
  background: var(--ph-cream);
}
.ph-login-note a {
  display: inline-flex;
  gap: 6px;
  align-items: center;
  margin-top: 6px;
  font-weight: 600;
  color: var(--ph-muted);
}
.ph-login-error {
  display: flex;
  gap: 10px;
  align-items: flex-start;
  background: var(--ph-bad-bg);
  color: var(--ph-bad);
}
.ph-login-form {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.ph-login-field {
  position: relative;
  display: flex;
  align-items: center;
  min-height: 56px;
  border-radius: 16px;
  border: 1.5px solid var(--ph-line);
  background: #f8f3ec;
  padding: 0 6px 0 16px;
  gap: 12px;
  color: #a58a76;
}
.ph-login-field:focus-within {
  border-color: var(--ph-muted);
  background: var(--ph-card);
  box-shadow: 0 0 0 4px rgba(143, 116, 98, 0.14);
}
.ph-login-field.bad {
  border-color: #d4877d;
}
.ph-login-field input {
  flex: 1;
  min-width: 0;
  height: 52px;
  background: transparent;
  border: 0;
  outline: none;
  font-size: 16px;
  color: var(--ph-ink);
}
.ph-login-field input::placeholder {
  color: #a8927f;
}
.ph-login-eye {
  width: 44px;
  height: 44px;
  display: grid;
  place-items: center;
  color: var(--ph-muted);
}
.ph-login-who {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 8px 8px 8px 10px;
  border-radius: 18px;
  background: #f8f3ec;
  border: 1.5px solid var(--ph-line);
}
.ph-login-avatar {
  width: 40px;
  height: 40px;
  border-radius: 50%;
  background: var(--ph-ink);
  color: var(--ph-cream);
  display: grid;
  place-items: center;
  font-size: 13px;
  font-weight: 700;
  flex: none;
}
.ph-login-change {
  min-height: 44px;
  padding: 0 8px;
  font-size: 13px;
  font-weight: 600;
  color: var(--ph-muted);
  text-decoration: underline;
  text-underline-offset: 3px;
}
.ph-login-remember {
  display: flex;
  justify-content: space-between;
  align-items: center;
  min-height: 44px;
  font-size: 14px;
  color: #5b4a3e;
  text-align: left;
}
.ph-login-switch {
  position: relative;
  width: 44px;
  height: 26px;
  border-radius: 999px;
  background: #e4d8ca;
  flex: none;
  transition: background 0.2s;
}
.ph-login-switch::after {
  content: "";
  position: absolute;
  top: 3px;
  left: 3px;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.2);
  transition: left 0.2s;
}
.ph-login-switch.on {
  background: var(--ph-ink);
}
.ph-login-switch.on::after {
  left: 21px;
}
/* Keyboard open: the header becomes a band with a small wordmark. */
.ph-login-kb .ph-login-head {
  height: 20dvh;
}
.ph-login-kb .ph-login-brand {
  flex-direction: row;
  justify-content: flex-start;
  padding-left: 24px;
}
.ph-login-kb .ph-login-word {
  width: 88px;
}
.ph-login-kb .ph-login-tag {
  display: none;
}
.ph-login-kb .ph-login-sheet {
  margin-top: calc(20dvh - 30px);
}
</style>
