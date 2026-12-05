<template>
  <!-- Staff notifications (docs/mobile/ONE_APP_PLAN.md step 6): the bell with
       the unread count, and the list in a panel (a sheet on phones). A tap
       marks one read and opens its page. Only for roles that get any. -->
  <template v-if="shown">
    <button
      type="button"
      class="relative"
      :class="phone ? 'ph-icon-btn' : 'w-8 h-8 rounded-full flex items-center justify-center text-white/90 hover:text-white hover:bg-white/15 transition-colors'"
      :aria-label="t('staffNotifications.title')"
      data-testid="staff-bell"
      @click="open = true"
    >
      <i class="pi pi-bell"></i>
      <span v-if="store.unread > 0" class="staff-bell-badge" data-testid="staff-bell-count">{{ store.unread > 9 ? "9+" : store.unread }}</span>
    </button>
    <Drawer v-model:visible="open" :position="phone ? 'bottom' : 'right'" :header="t('staffNotifications.title')" :class="phone ? 'ph-drawer ph-sheet !h-auto' : '!w-[24rem]'" data-testid="staff-bell-panel">
      <div class="flex justify-end mb-2" v-if="store.unread > 0">
        <button type="button" class="text-sm font-semibold text-[var(--p-primary-700)]" data-testid="staff-bell-read-all" @click="store.readAll()">
          {{ t("staffNotifications.readAll") }}
        </button>
      </div>
      <p v-if="!store.items.length" class="text-sm text-gray-500 py-6 text-center" data-testid="staff-bell-empty">{{ t("staffNotifications.empty") }}</p>
      <ul v-else class="divide-y divide-gray-100">
        <li v-for="n in store.items" :key="n.id">
          <button type="button" class="w-full text-left py-3 flex gap-3" data-testid="staff-bell-item" @click="openOne(n)">
            <span class="mt-1.5 w-2 h-2 rounded-full flex-shrink-0" :class="n.read_at ? 'bg-transparent' : 'bg-[var(--p-primary-color)]'"></span>
            <span class="min-w-0">
              <span class="block text-sm font-bold text-gray-900">{{ n.title }}</span>
              <span class="block text-sm text-gray-600">{{ n.body }}</span>
              <span class="block text-xs text-gray-400 mt-0.5">{{ formatDate(n.created_at, locale, "weekdayTime") }}</span>
            </span>
          </button>
        </li>
      </ul>
    </Drawer>
  </template>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useRouter } from "vue-router";
import Drawer from "primevue/drawer";
import { useAuthStore } from "../stores/auth";
import { useStaffNotificationsStore, type StaffNotification } from "../stores/staffNotifications";
import { formatDate } from "../utils/format";

// `phone`: drawn on the dark phone header (design B).
defineProps<{ phone?: boolean }>();
const { t, locale } = useI18n();
const router = useRouter();
const auth = useAuthStore();
const store = useStaffNotificationsStore();
const open = ref(false);

// The roles with any kind (server/domain/staffNotifications.js): not the owner, not clients.
const shown = computed(() => auth.isAuthenticated && ["staff", "frontdesk", "admin", "super_admin"].includes(String(auth.user?.role)));

const reload = () => shown.value && store.load();
onMounted(() => {
  if (!store.loaded) reload();
  window.addEventListener("staff-notifications-changed", reload);
});
onBeforeUnmount(() => window.removeEventListener("staff-notifications-changed", reload));
// Opening the panel brings it up to date.
watch(open, (isOpen) => isOpen && reload());

const openOne = async (n: StaffNotification) => {
  await store.read(n);
  open.value = false;
  if (n.url && n.url.startsWith("/app")) router.push(n.url);
};
</script>

<style scoped>
.staff-bell-badge {
  position: absolute;
  top: -4px;
  right: -4px;
  min-width: 18px;
  height: 18px;
  padding: 0 4px;
  border-radius: 999px;
  background: #a8443a;
  color: #fff;
  font-size: 10px;
  font-weight: 700;
  display: grid;
  place-items: center;
}
</style>
