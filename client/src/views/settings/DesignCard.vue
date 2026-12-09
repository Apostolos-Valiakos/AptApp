<template>
  <!-- The user's own look, kept on their account: on a computer the new
       design or the classic one (docs/redesign/WEB_REDESIGN_PLAN.md step 1);
       on a phone (`phone`) the phone's own choice, the phone design or the
       classic look of before it (step 9b). Each screen shows only its own. -->
  <div class="bg-white rounded-2xl shadow-sm border border-gray-100 p-6" :data-testid="phone ? 'phone-design-card' : 'design-card'">
    <h3 class="font-bold text-gray-900 mb-1">{{ t("profile.design.title") }}</h3>
    <p class="text-xs text-gray-500 mb-4">{{ phone ? t("profile.design.phoneNote") : t("profile.design.note") }}</p>
    <div class="flex items-center justify-between gap-3">
      <label for="design-switch" class="text-sm text-gray-700">{{ t("profile.design.label") }}</label>
      <div class="flex items-center gap-3">
        <span class="text-sm font-semibold text-gray-600" data-testid="design-state">
          {{ isNew ? t("profile.design.on") : t("profile.design.off") }}
        </span>
        <ToggleSwitch
          inputId="design-switch"
          :modelValue="isNew"
          :disabled="saving"
          data-testid="design-switch"
          @update:modelValue="save"
        />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import ToggleSwitch from "primevue/toggleswitch";
import { useThemeStore } from "../../stores/themes";
import { useNotify } from "../../composables/useNotify";

const props = defineProps<{ phone?: boolean }>();
const { t } = useI18n();
const theme = useThemeStore();
const notify = useNotify();
const saving = ref(false);
const isNew = computed(() => (props.phone ? theme.phoneDesign : theme.design) === "new");

// Shown at once; put back if the server refuses.
const save = async (on: boolean) => {
  saving.value = true;
  try {
    const design = on ? "new" : "classic";
    await (props.phone ? theme.savePhoneDesign(design) : theme.saveDesign(design));
  } catch {
    notify.error(t("profile.design.saveFailed"));
  } finally {
    saving.value = false;
  }
};
</script>
