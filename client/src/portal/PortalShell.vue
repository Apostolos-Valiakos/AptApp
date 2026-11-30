<template>
  <!-- The portal's frame in design B (docs/mobile/MOBILE_PLAN.md step 11):
       the dark brand header, the page on a cream sheet in a phone-width
       column (centred on a computer), and the floating tab bar with Book
       raised in the middle. On a computer the assistant opens beside the
       column. -->
  <div class="portal-shell ph-portal min-h-screen flex">
    <div class="flex-1 min-w-0 flex flex-col">
      <header class="ph-portal-head ph-header-bg" data-testid="portal-header">
        <div class="ph-portal-row">
          <span class="flex items-center min-w-0" data-testid="portal-brand">
            <span class="ph-portal-word" role="img" :aria-label="shop.name"></span>
          </span>
          <div class="flex items-center gap-2 flex-shrink-0">
            <button
              v-if="shop.aiEnabled"
              type="button"
              class="ph-icon-btn"
              :class="{ 'ph-portal-on': assistant.visible }"
              :aria-label="t('portal.nav.assistant')"
              data-testid="assistant-button"
              @click="assistant.visible ? assistant.close() : assistant.open()"
            >
              <i class="pi pi-sparkles"></i>
            </button>
            <button type="button" class="ph-icon-btn relative" :aria-label="t('portal.nav.activity')" data-testid="activity-button" @click="activity.open">
              <i class="pi pi-bell"></i>
              <span v-if="activity.unreadCount.value > 0" class="ph-portal-badge">
                {{ activity.unreadCount.value > 9 ? "9+" : activity.unreadCount.value }}
              </span>
            </button>
          </div>
        </div>
      </header>

      <main class="ph-portal-sheet">
        <div class="ph-portal-col">
          <router-view />
        </div>
      </main>
    </div>

    <aside v-if="wide && shop.aiEnabled && assistant.visible" class="w-[380px] flex-shrink-0 sticky top-0 h-screen flex flex-col border-l border-[var(--portal-border)] bg-[var(--portal-card)]" data-testid="portal-side-panel">
      <div class="h-14 px-4 flex items-center justify-between border-b border-[var(--portal-border)]">
        <span class="font-semibold">{{ t("portal.ai.title") }}</span>
        <Button icon="pi pi-times" text rounded :aria-label="t('portal.nav.closeAssistant')" @click="assistant.close()" />
      </div>
      <div class="flex-1 min-h-0"><AiChat /></div>
    </aside>

    <nav class="ph-portal-tabs" :aria-label="t('portal.nav.main')" data-testid="portal-tabs">
      <router-link
        v-for="tab in tabs"
        :key="tab.to"
        :to="tab.to"
        class="ph-portal-tab"
        :class="{ on: isActive(tab) && !tab.raised }"
        :aria-current="isActive(tab) ? 'page' : undefined"
      >
        <!-- Book: the raised square in the middle, its name for screen readers only. -->
        <template v-if="tab.raised">
          <span class="portal-tab-book ph-portal-book"><i :class="tab.icon"></i></span>
          <span class="sr-only">{{ t(tab.label) }}</span>
        </template>
        <template v-else>
          <i :class="tab.icon"></i>
          <span>{{ t(tab.label) }}</span>
        </template>
      </router-link>
    </nav>

    <Drawer v-if="!wide && shop.aiEnabled" v-model:visible="assistantVisible" position="bottom" :header="t('portal.ai.title')" class="!h-[85vh]" :dt="{ root: { borderRadius: '28px 28px 0 0' } }">
      <AiChat />
    </Drawer>

    <BookingSuccessSheet />

    <Dialog v-model:visible="activity.visible.value" modal :style="{ width: '400px', maxWidth: '92vw' }">
      <template #header>
        <div class="flex items-center justify-between w-full pr-4">
          <span class="font-bold">{{ t("portal.notificationHistory.title") }}</span>
          <button v-if="activity.unreadCount.value > 0" type="button" class="text-xs font-semibold text-[var(--portal-accent-text)]" @click="activity.markAllRead">
            {{ t("portal.notificationHistory.markAllRead") }}
          </button>
        </div>
      </template>
      <ActivityList :items="activity.items.value" :loading="activity.loading.value" @open="activity.openItem" />
    </Dialog>
  </div>
</template>

<script setup lang="ts">
import "./theme/portal.css";
import { computed, onMounted } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useI18n } from "vue-i18n";
import Button from "primevue/button";
import Dialog from "primevue/dialog";
import Drawer from "primevue/drawer";
import AiChat from "./components/AiChat.vue";
import ActivityList from "./components/ActivityList.vue";
import BookingSuccessSheet from "./components/BookingSuccessSheet.vue";
import { usePortalTheme } from "./composables/usePortalTheme";
import { usePortalNotifications } from "./composables/usePortalNotifications";
import { usePortalInstall, setShopManifest } from "./composables/usePortalInstall";
import { useMinWidth, PORTAL_DESKTOP_WIDTH } from "./composables/useMinWidth";
import { useAssistantStore } from "./stores/assistant";
import { usePortalShopStore } from "./stores/shop";
import { usePortalBookingActions } from "./composables/usePortalBookingActions";
import { useReminders } from "./native/useReminders";
import { usePush } from "./native/usePush";

type Tab = { to: string; label: string; icon: string; raised?: boolean; also?: string[] };
const tabs: Tab[] = [
  { to: "/portal/home", label: "portal.nav.home", icon: "pi pi-home" },
  { to: "/portal/bookings", label: "portal.nav.bookings", icon: "pi pi-calendar" },
  { to: "/portal/book", label: "portal.nav.book", icon: "pi pi-plus", raised: true },
  { to: "/portal/wallet", label: "portal.nav.wallet", icon: "pi pi-wallet" },
  { to: "/portal/profile", label: "portal.nav.profile", icon: "pi pi-user" },
];

const route = useRoute();
const { t } = useI18n();
const wide = useMinWidth(PORTAL_DESKTOP_WIDTH);
const shop = usePortalShopStore();
const assistant = useAssistantStore();
const activity = usePortalNotifications();
const assistantVisible = computed({ get: () => assistant.visible, set: (v) => (v ? assistant.open() : assistant.close()) });

usePortalTheme();
usePortalInstall();

// "Book" stays lit while moving a booking (/portal/book/reschedule/…).
const isActive = (tab: Tab) => route.path === tab.to || route.path.startsWith(`${tab.to}/`);


// In the Android app: a reminder's Confirm / Directions / tap, and shop
// announcements once notifications are allowed. Nothing in a browser.
const router = useRouter();
const actions = usePortalBookingActions();
useReminders().listenForActions(router, (id) => actions.confirmAttendance(id));

onMounted(async () => {
  void usePush().register(router);
  await shop.load();
  if (shop.shop?.id) setShopManifest(shop.shop.id);
});
</script>

<style scoped>
/* Design B for the portal: the staff app's phone look (assets/phone.css). */
.ph-portal {
  background: var(--ph-cream);
}
.ph-portal-head {
  position: sticky;
  top: 0;
  z-index: 30;
  padding: calc(var(--ph-safe-top) + 8px) 0 34px;
}
.ph-portal-row {
  max-width: 480px;
  margin: 0 auto;
  min-height: 44px;
  padding: 0 16px 0 20px;
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.ph-portal-word {
  display: block;
  width: 70px;
  aspect-ratio: 600 / 209;
  background-color: var(--ph-cream);
  -webkit-mask: url("../assets/brand/pure-word.png") center / contain no-repeat;
  mask: url("../assets/brand/pure-word.png") center / contain no-repeat;
}
.ph-portal-on {
  background: var(--ph-cream) !important;
  color: var(--ph-ink) !important;
}
.ph-portal-badge {
  position: absolute;
  top: -4px;
  right: -4px;
  min-width: 18px;
  height: 18px;
  padding: 0 4px;
  border-radius: 999px;
  background: var(--ph-bad);
  color: #fff;
  font-size: 10px;
  font-weight: 700;
  display: grid;
  place-items: center;
}
.ph-portal-sheet {
  position: relative;
  z-index: 31;
  flex: 1;
  margin-top: -26px;
  background: var(--ph-cream);
  border-radius: 26px 26px 0 0;
}
.ph-portal-col {
  max-width: 480px;
  margin: 0 auto;
  padding-bottom: calc(var(--ph-safe-bottom) + 104px);
}
.ph-portal-tabs {
  position: fixed;
  left: 50%;
  bottom: calc(var(--ph-safe-bottom) + 14px);
  transform: translateX(-50%);
  width: min(456px, calc(100% - 24px));
  z-index: 40;
  display: flex;
  align-items: flex-end;
  height: 66px;
  background: var(--ph-card);
  border: 1px solid var(--ph-line);
  border-radius: 24px;
  box-shadow: 0 10px 30px -12px rgba(42, 33, 27, 0.35);
}
.ph-portal-tab {
  flex: 1;
  min-height: 64px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  font-size: 10.5px;
  font-weight: 600;
  color: #a8927f;
}
.ph-portal-tab i {
  font-size: 19px;
}
.ph-portal-tab.on {
  color: var(--ph-ink);
}
.ph-portal-tab.on::after {
  content: "";
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: var(--ph-accent);
}
.ph-portal-book {
  width: 54px;
  height: 54px;
  margin-top: -26px;
  border-radius: 18px;
  background: var(--ph-ink);
  color: var(--ph-cream);
  display: grid;
  place-items: center;
  box-shadow: 0 12px 24px -10px rgba(42, 33, 27, 0.6);
}
</style>
