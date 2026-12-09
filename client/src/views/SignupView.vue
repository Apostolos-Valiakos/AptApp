<template>
  <!-- Phones: the login's look (design B), the PURE header with the form in a
       sheet under it. Computers: the login's card (assets/pureLogin.css). -->
  <div
    :class="isPhone ? 'ph-signup' : 'pure-login'"
    :data-testid="isPhone ? 'phone-signup' : 'computer-signup'"
  >
    <header v-if="isPhone" class="ph-signup-head ph-header-bg">
      <span class="ph-signup-word" aria-label="Pure Massage & Spa Experience"></span>
    </header>
    <div :class="isPhone ? 'ph-signup-sheet' : 'pure-login-card'">
      <span v-if="!isPhone" class="pure-login-logo" aria-label="Pure Massage & Spa Experience" data-testid="signup-logo"></span>
      <div v-if="!tokenError">
        <div :class="isPhone ? 'mb-6' : ''">
          <h2 :class="isPhone ? 'ph-serif text-[30px] leading-tight' : 'pure-login-title'">{{ t('signup.title') }}</h2>
          <p :class="isPhone ? 'mt-2 text-sm text-gray-600' : 'pure-login-subtitle'">
            {{ t('signup.subtitle') }}
          </p>
        </div>

        <form class="space-y-6" @submit.prevent="handleSignup">
          <GenderPicker v-model="gender" />
          <div>
            <label :class="labelClass"
              >{{ t('signup.password') }}</label
            >
            <Password
              v-model="password"
              toggleMask
              class="w-full mt-1"
              :inputClass="inputClass"
            />
            <small class="block mt-1" :class="password && !passwordOk(password) ? 'text-red-500' : isPhone ? 'text-gray-500' : 'pure-login-help'" data-testid="password-rule">{{ t("common.passwordRule") }}</small>
          </div>
          <div>
            <label :class="labelClass"
              >{{ t('signup.confirmPassword') }}</label
            >
            <Password
              v-model="confirmPassword"
              :feedback="false"
              toggleMask
              class="w-full mt-1"
              :inputClass="inputClass"
            />
            <small
              v-if="password !== confirmPassword && confirmPassword"
              class="text-red-500"
              >{{ t('signup.passwordMismatch') }}</small
            >
          </div>
          <Button
            type="submit"
            :label="t('signup.createAccount')"
            class="w-full"
            :class="isPhone ? '' : 'pure-login-submit'"
            :loading="loading"
            :disabled="!isFormValid"
          />
        </form>
      </div>

      <div v-else class="text-center">
        <i class="pi pi-times-circle text-red-500 text-5xl mb-4"></i>
        <h3 :class="isPhone ? 'text-xl font-bold text-gray-900' : 'pure-login-title'">{{ t('signup.invalidLink') }}</h3>
        <p class="text-gray-600 mt-2">
          {{ t('signup.invalidLinkDetail') }}
        </p>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { useNotify } from "../composables/useNotify";
import { ref, computed, onMounted } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useToast } from "primevue/usetoast";
import { useI18n } from "vue-i18n";
import Password from "primevue/password";
import { passwordOk } from "../utils/password";
import GenderPicker from "../components/GenderPicker.vue";
import Button from "primevue/button";
import { useIsPhone } from "../composables/useIsPhone";
import "@fontsource/noto-serif-display/300.css";
import "../assets/pureLogin.css";

const isPhone = useIsPhone();
// Computers: the login card's labels and fields.
const labelClass = computed(() => (isPhone.value ? "block text-sm font-medium text-gray-700" : "pure-login-label"));
const inputClass = computed(() => (isPhone.value ? "w-full" : "w-full pure-login-input"));

const route = useRoute();
const router = useRouter();
const toast = useToast();
const notify = useNotify();
const { t } = useI18n();

const password = ref("");
const confirmPassword = ref("");
const loading = ref(false);
const tokenError = ref(false);
const token = route.query.token as string;

// Required at sign-up: the client's own answer is saved on their record.
const gender = ref<string | null>(null);
const isFormValid = computed(
  () => !!gender.value && passwordOk(password.value) && password.value === confirmPassword.value,
);

onMounted(() => {
  if (!token) tokenError.value = true;
});

const handleSignup = async () => {
  loading.value = true;
  try {
    const res = await fetch("/api/v1/signup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, password: password.value, gender: gender.value }),
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.error || t('signup.createFailed'));

    toast.add({
      severity: "success",
      summary: t('signup.accountCreated'),
      detail: t('signup.canLogInNow'),
      life: 3000,
    });
    router.push("/login");
  } catch (err: any) {
    notify.error(err.message);
  } finally {
    loading.value = false;
  }
};
</script>

<style scoped>
/* Phones (design B): as the login. */
.ph-signup {
  min-height: 100vh;
  min-height: 100dvh;
  background: var(--ph-card);
  color: var(--ph-ink);
}
.ph-signup-head {
  height: 28dvh;
  display: grid;
  place-items: center;
  padding-top: var(--ph-safe-top);
}
.ph-signup-word {
  width: 130px;
  aspect-ratio: 600 / 209;
  background-color: var(--ph-cream);
  -webkit-mask: url("../assets/brand/pure-word.png") center / contain no-repeat;
  mask: url("../assets/brand/pure-word.png") center / contain no-repeat;
}
.ph-signup-sheet {
  position: relative;
  margin-top: -30px;
  background: var(--ph-card);
  border-radius: 30px 30px 0 0;
  padding: 26px 24px calc(var(--ph-safe-bottom) + 26px);
}
</style>
