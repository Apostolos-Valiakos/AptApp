<template>
  <!-- Why a card's changes weren't saved by the page's save (they are kept). -->
  <p v-if="message" class="text-xs text-red-600 mt-3 flex items-center gap-1.5" role="alert" data-testid="card-save-error">
    <i class="pi pi-exclamation-circle"></i>
    {{ t("profile.saveAll.cardFailed", { reason: message }) }}
  </p>
</template>

<script setup lang="ts">
import { useI18n } from "vue-i18n";

defineProps<{ message: string }>();
const { t } = useI18n();
</script>
