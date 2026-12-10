<template>
  <!-- The phone's floating tab bar (design B), its tabs by role
       (composables/useNavItems.ts). A page opened from «Περισσότερα» keeps
       that tab lit. In the middle, raised as the portal's Book, the +: the
       page's own "new" form (a client on Clients, a product on Products…),
       elsewhere a new booking. Not for therapists (the calendar is read-only
       for them) or the platform's owner. -->
  <nav v-if="tabs.length" class="ph-tabs" :aria-label="t('nav.tabs')" data-testid="phone-tabs">
    <router-link
      v-for="tab in leftTabs"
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
    <div v-if="plusShown" class="ph-tab">
      <button type="button" class="ph-tab-plus" :aria-label="t('nav.plus.label')" data-testid="phone-plus" @click="onPlus">
        <i class="pi pi-plus"></i>
      </button>
    </div>
    <router-link
      v-for="tab in rightTabs"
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
import { useRoute, useRouter } from "vue-router";
import { useI18n } from "vue-i18n";
import { useNavItems } from "../../composables/useNavItems";
import { useAuthStore } from "../../stores/auth";
import { NEW_QUERY } from "../../composables/useNewFromLink";

const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const authStore = useAuthStore();
const { phoneTabs: tabs, visibleNavItems } = useNavItems();

const activeKey = computed(() => {
  // A page opened from a tab's page (the bonus from the analytics) keeps that tab lit.
  const path = typeof route.meta.phoneTab === "string" ? route.meta.phoneTab : route.path;
  const exact = tabs.value.find((tab) => path === tab.path || path.startsWith(`${tab.path}/`));
  if (exact) return exact.key;
  return tabs.value.some((tab) => tab.key === "more") ? "more" : null;
});

// The pages whose own "new" form the + opens (each opens it on ?new=1,
// composables/useNewFromLink.ts); any other page: a new booking.
const CALENDAR = "/app/scheduler";
const PAGES_WITH_NEW = [
  CALENDAR,
  "/app/clients",
  "/app/products",
  "/app/gift-cards",
  "/app/services",
  "/app/staff",
  "/app/expenses",
  "/app/packages",
  "/app/membership-tiers",
];
const plusShown = computed(() => !authStore.isStaff && !authStore.isOwner && visibleNavItems.value.some((i) => i.path === CALENDAR));
// The + sits in the middle: half the tabs on each side (the extra one left).
const half = computed(() => (plusShown.value ? Math.ceil(tabs.value.length / 2) : tabs.value.length));
const leftTabs = computed(() => tabs.value.slice(0, half.value));
const rightTabs = computed(() => tabs.value.slice(half.value));

const onPlus = () => {
  const path = PAGES_WITH_NEW.includes(route.path) ? route.path : CALENDAR;
  router.push({ path, query: { [NEW_QUERY]: "1" } });
};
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
/* Raised over the bar, as the portal's Book (portal/PortalShell.vue). */
.ph-tab-plus {
  width: 54px;
  height: 54px;
  margin-top: -26px;
  border-radius: 18px;
  background: var(--ph-ink);
  color: var(--ph-cream);
  display: grid;
  place-items: center;
  box-shadow: 0 12px 24px -10px rgba(42, 33, 27, 0.6);
  -webkit-tap-highlight-color: transparent;
}
.ph-tab-plus i {
  font-size: 20px;
}
</style>
