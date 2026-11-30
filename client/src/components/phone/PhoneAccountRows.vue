<template>
  <!-- Phones (design B): the language and signing out, on «Περισσότερα» and on
       the profile page (a therapist's phone has no «Περισσότερα» tab). -->
  <div class="space-y-3" :data-testid="testid">
    <div class="ph-card overflow-hidden">
      <slot />
      <div class="ph-account-row">
        <span class="ph-account-icon"><i class="pi pi-globe"></i></span>
        <b class="flex-1">{{ t("nav.language") }}</b>
        <div class="ph-seg w-[112px]" role="group" :aria-label="t('nav.language')">
          <button v-for="l in ['el', 'en']" :key="l" type="button" :aria-pressed="locale === l" :data-testid="`${testid}-lang-${l}`" @click="setLanguage(l)">
            {{ l.toUpperCase() }}
          </button>
        </div>
      </div>
    </div>
    <button type="button" class="ph-btn ph-btn-ghost w-full !text-[var(--ph-bad)]" :data-testid="`${testid}-logout`" @click="logout">
      <i class="pi pi-sign-out"></i>{{ t("nav.logout") }}
    </button>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from "vue-i18n";
import { setLocale } from "../../i18n";
import { useLogout } from "../../composables/useLogout";

defineProps<{ testid: string }>();
const { t, locale } = useI18n();
const logoutAndClear = useLogout();
const logout = () => logoutAndClear("/");
const setLanguage = (lang: string) => {
  setLocale(lang);
  try {
    localStorage.setItem("locale", lang);
  } catch {
    // this visit only
  }
};
</script>

<style scoped>
.ph-account-row,
:slotted(.ph-account-row) {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 58px;
  padding: 8px 14px;
  border-bottom: 1px solid var(--ph-line);
  color: var(--ph-ink);
  font-size: 14.5px;
}
.ph-account-row:last-child {
  border-bottom: 0;
}
.ph-account-icon,
:slotted(.ph-account-icon) {
  width: 40px;
  height: 40px;
  border-radius: 13px;
  background: var(--ph-cream);
  display: grid;
  place-items: center;
  flex: none;
}
</style>
