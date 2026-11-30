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
    <PhoneAccountRows testid="more">
      <router-link to="/app/profile" class="ph-account-row" data-testid="more-profile">
        <span class="ph-account-icon"><i class="pi pi-user"></i></span>
        <b class="flex-1">{{ t("nav.profile") }}</b>
        <i class="pi pi-chevron-right text-xs text-[#c9b6a5]"></i>
      </router-link>
    </PhoneAccountRows>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from "vue-i18n";
import { useNavItems } from "../composables/useNavItems";
import PhoneAccountRows from "../components/phone/PhoneAccountRows.vue";

const { t } = useI18n();
const { moreGroups } = useNavItems();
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
