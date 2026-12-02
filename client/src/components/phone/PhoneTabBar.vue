<template>
  <!-- The phone's floating tab bar (design B), its tabs by role
       (composables/useNavItems.ts). A page opened from «Περισσότερα» keeps
       that tab lit. -->
  <nav v-if="tabs.length" class="ph-tabs" :aria-label="t('nav.tabs')" data-testid="phone-tabs">
    <router-link
      v-for="tab in tabs"
      :key="tab.key"
      :to="tab.path"
      class="ph-tab"
      :class="{ on: tab.key === activeKey }"
      :aria-current="tab.key === activeKey ? 'page' : undefined"
      :data-testid="`phone-tab-${tab.key}`"
    >
      <i :class="tab.icon"></i>
      <span>{{ tab.label }}</span>
    </router-link>
  </nav>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useRoute } from "vue-router";
import { useI18n } from "vue-i18n";
import { useNavItems } from "../../composables/useNavItems";

const { t } = useI18n();
const route = useRoute();
const { phoneTabs: tabs } = useNavItems();

const activeKey = computed(() => {
  // A page opened from a tab's page (the bonus from the analytics) keeps that tab lit.
  const path = typeof route.meta.phoneTab === "string" ? route.meta.phoneTab : route.path;
  const exact = tabs.value.find((tab) => path === tab.path || path.startsWith(`${tab.path}/`));
  if (exact) return exact.key;
  return tabs.value.some((tab) => tab.key === "more") ? "more" : null;
});
</script>

<style scoped>
.ph-tabs {
  position: fixed;
  left: 12px;
  right: 12px;
  bottom: calc(var(--ph-safe-bottom) + 14px);
  z-index: 45;
  display: flex;
  height: 66px;
  background: var(--ph-card);
  border: 1px solid var(--ph-line);
  border-radius: 24px;
  box-shadow: 0 10px 30px -12px rgba(42, 33, 27, 0.35);
}
/* The strip under the bar (the home indicator's room) in the page colour, so
   lists don't show through below it. */
.ph-tabs::after {
  content: "";
  position: absolute;
  left: -13px;
  right: -13px;
  top: calc(100% + 1px);
  height: calc(var(--ph-safe-bottom) + 16px);
  background: var(--ph-cream);
}
.ph-tab {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  font-size: 10.5px;
  font-weight: 600;
  color: #a8927f;
  -webkit-tap-highlight-color: transparent;
}
.ph-tab i {
  font-size: 19px;
}
.ph-tab.on {
  color: var(--ph-ink);
}
.ph-tab.on::after {
  content: "";
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: var(--ph-accent);
}
</style>
