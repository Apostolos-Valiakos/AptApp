<template>
  <!-- «Περισσότερα» (phones only, design B): every page the role can open
       that isn't a tab, grouped, then the account: profile, language and
       signing out. The list is the computer's menu (composables/useNavItems). -->
  <div class="space-y-1" data-testid="more-page">
    <template v-for="g in moreGroups" :key="g.group">
      <div class="ph-label px-1 pt-3 pb-2">{{ g.label }}</div>
      <div class="ph-card overflow-hidden">
        <router-link
          v-for="item in g.items"
          :key="item.path"
          :to="item.path"
          class="ph-more-row"
          :data-testid="`more-${item.path.split('/').pop()}`"
        >
          <span class="ph-more-icon"><i :class="item.icon"></i></span>
          <b class="flex-1 min-w-0 truncate">{{ item.label }}</b>
          <i class="pi pi-chevron-right text-xs text-[#c9b6a5]"></i>
        </router-link>
      </div>
    </template>

    <div class="ph-label px-1 pt-3 pb-2">{{ t("nav.groups.account") }}</div>
    <div class="ph-card overflow-hidden">
      <router-link to="/app/profile" class="ph-more-row" data-testid="more-profile">
        <span class="ph-more-icon"><i class="pi pi-user"></i></span>
        <b class="flex-1">{{ t("nav.profile") }}</b>
        <i class="pi pi-chevron-right text-xs text-[#c9b6a5]"></i>
      </router-link>
      <div class="ph-more-row">
        <span class="ph-more-icon"><i class="pi pi-globe"></i></span>
        <b class="flex-1">{{ t("nav.language") }}</b>
        <div class="ph-seg w-[112px]" role="group" :aria-label="t('nav.language')">
          <button v-for="l in ['el', 'en']" :key="l" type="button" :aria-pressed="locale === l" :data-testid="`more-lang-${l}`" @click="setLanguage(l)">
            {{ l.toUpperCase() }}
          </button>
        </div>
      </div>
    </div>
    <button type="button" class="ph-btn ph-btn-ghost w-full !mt-4 !text-[var(--ph-bad)]" data-testid="more-logout" @click="logout">
      <i class="pi pi-sign-out"></i>{{ t("nav.logout") }}
    </button>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from "vue-i18n";
import { setLocale } from "../i18n";
import { useNavItems } from "../composables/useNavItems";
import { useLogout } from "../composables/useLogout";

const { t, locale } = useI18n();
const { moreGroups } = useNavItems();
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
.ph-more-row {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 58px;
  padding: 8px 14px;
  border-bottom: 1px solid var(--ph-line);
  color: var(--ph-ink);
  font-size: 14.5px;
}
.ph-more-row:last-child {
  border-bottom: 0;
}
.ph-more-icon {
  width: 40px;
  height: 40px;
  border-radius: 13px;
  background: var(--ph-cream);
  display: grid;
  place-items: center;
  flex: none;
}
</style>
