<template>
  <!-- The user's own look on a computer (docs/redesign/WEB_REDESIGN_PLAN.md
       step 1): the new design or the classic one, kept on their account.
       Phones have one look, so the card isn't shown there. -->
  <div class="bg-white rounded-2xl shadow-sm border border-gray-100 p-6" data-testid="design-card">
    <h3 class="font-bold text-gray-900 mb-1">{{ t("profile.design.title") }}</h3>
    <p class="text-xs text-gray-500 mb-4">{{ t("profile.design.note") }}</p>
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

const { t } = useI18n();
const theme = useThemeStore();
const notify = useNotify();
const saving = ref(false);
const isNew = computed(() => theme.design === "new");

const save = async (on: boolean) => {
  saving.value = true;
  try {
    await theme.saveDesign(on ? "new" : "classic");
  } catch {
    notify.error(t("profile.design.saveFailed"));
  } finally {
    saving.value = false;
  }
};
</script>
