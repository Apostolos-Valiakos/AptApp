<template>
  <!-- Staff notifications (docs/mobile/ONE_APP_PLAN.md step 6): a switch for
       each kind this login's role gets, and in the app, notifications on the
       phone itself. Off means none of that kind: not on the bell, not on the
       phone. -->
  <div class="bg-white rounded-2xl shadow-sm border border-gray-100 p-6" data-testid="staff-notification-settings">
    <h3 class="font-bold text-gray-900 mb-1">{{ t("staffNotifications.settingsTitle") }}</h3>
    <p class="text-xs text-gray-500 mb-4">{{ t("staffNotifications.settingsNote") }}</p>

    <p v-if="loadFailed" class="text-sm text-red-600" data-testid="staff-notification-settings-error">{{ t("staffNotifications.loadFailed") }}</p>
    <p v-else-if="loaded && !store.kinds.length" class="text-sm text-gray-500">{{ t("staffNotifications.noneForRole") }}</p>

    <div v-for="kind in store.kinds" :key="kind" class="flex items-center justify-between gap-3 py-2">
      <label :for="`notify-${kind}`" class="text-sm text-gray-700">{{ t(`staffNotifications.kinds.${kind}`) }}</label>
      <ToggleSwitch
        :inputId="`notify-${kind}`"
        :modelValue="!store.off.includes(kind)"
        :data-testid="`notify-${kind}`"
        @update:modelValue="(on: boolean) => setKind(kind, on)"
      />
    </div>

    <!-- In the app: the phone's own notifications, once Firebase is set up. -->
    <div v-if="push.available && store.kinds.length" class="flex items-center justify-between gap-3 pt-3 mt-2 border-t border-gray-100" data-testid="staff-notification-phone">
      <span class="text-sm text-gray-700">{{ t("staffNotifications.onPhone") }}</span>
      <span v-if="phoneOn" class="text-sm font-semibold text-green-700"><i class="pi pi-check text-xs"></i> {{ t("staffNotifications.phoneOn") }}</span>
      <button v-else type="button" class="text-sm font-semibold text-[var(--p-primary-700)]" @click="turnOnPhone">{{ t("staffNotifications.turnOn") }}</button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import { useRouter } from "vue-router";
import ToggleSwitch from "primevue/toggleswitch";
import { useStaffNotificationsStore } from "../../stores/staffNotifications";
import { usePush } from "../../portal/native/usePush";
import { useNotify } from "../../composables/useNotify";

const { t } = useI18n();
const router = useRouter();
const notify = useNotify();
const store = useStaffNotificationsStore();
const push = usePush();
const loaded = ref(false);
const loadFailed = ref(false);
const phoneOn = ref(false);

onMounted(async () => {
  try {
    await store.loadSettings();
  } catch {
    loadFailed.value = true;
  }
  loaded.value = true;
  phoneOn.value = await push.allowed();
});

const setKind = async (kind: string, on: boolean) => {
  try {
    await store.setKind(kind, on);
  } catch {
    notify.error(t("staffNotifications.saveFailed"));
  }
};

const turnOnPhone = async () => {
  phoneOn.value = await push.enable(router);
  if (!phoneOn.value) notify.error(t("staffNotifications.phoneRefused"));
};
</script>
