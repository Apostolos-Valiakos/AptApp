<template>
  <!-- A client's gender: Γυναίκα or Άνδρας (required for new clients; see
       migration 0030). Empty until one is picked; `invalid` outlines it red. -->
  <div>
    <span class="block text-sm font-medium text-gray-700 mb-1" :id="labelId">{{ t("gender.label") }}</span>
    <SelectButton
      :modelValue="model"
      :options="options"
      optionLabel="label"
      optionValue="value"
      :allowEmpty="true"
      :aria-labelledby="labelId"
      :invalid="invalid"
      class="w-full"
      :pt="{ pcToggleButton: { root: { class: 'flex-1' } } }"
      data-testid="gender-picker"
      @update:modelValue="(v: string | null) => (model = v)"
    />
    <small v-if="invalid" class="block text-red-500 mt-1" data-testid="gender-required">{{ t("gender.required") }}</small>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import SelectButton from "primevue/selectbutton";

defineProps<{ invalid?: boolean }>();
const model = defineModel<string | null | undefined>();
const { t } = useI18n();
const labelId = `gender-${Math.random().toString(36).slice(2, 8)}`;
const options = computed(() => [
  { label: t("gender.female"), value: "female" },
  { label: t("gender.male"), value: "male" },
]);
</script>
