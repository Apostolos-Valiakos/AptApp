<template>
  <!-- A list page on a phone (design B, MOBILE_PLAN step 6): a search box,
       one rounded list, a row opens the item, ⋯ its actions in a sheet, and
       + a new one. Each page says what a row shows; the items are all loaded
       already, so the search is done here (accent-insensitive). -->
  <div class="space-y-3" :data-testid="testid">
    <slot name="top" />
    <label class="ph-search">
      <i class="pi pi-search"></i>
      <input v-model="query" type="search" :placeholder="searchLabel || t('common.search')" :aria-label="searchLabel || t('common.search')" :data-testid="`${testid}-search`" />
    </label>
    <div class="ph-label px-1">{{ countLabel ?? shown.length }}</div>
    <div v-if="shown.length" class="ph-list">
      <div v-for="item in shown" :key="keyOf(item)" class="ph-row" :data-testid="`${testid}-row`">
        <button type="button" class="flex items-center gap-3 flex-1 min-w-0 text-left min-h-[44px]" @click="emit('open', item)">
          <span v-if="row(item).icon" class="ph-avatar !bg-[var(--ph-cream)] !text-[var(--ph-ink)]"><i :class="row(item).icon"></i></span>
          <span v-else class="ph-avatar">{{ initials(row(item).title) }}</span>
          <span class="ph-row-main" :class="{ 'opacity-50': row(item).dim }">
            <b>{{ row(item).title }}</b>
            <span v-if="row(item).subtitle">{{ row(item).subtitle }}</span>
          </span>
        </button>
        <span v-if="row(item).aside" class="ph-pill flex-none" :class="`ph-pill-${row(item).asideTone || 'mute'}`" :data-testid="`${testid}-aside`">{{ row(item).aside }}</span>
        <button v-if="actionsFor(item).length" type="button" class="ph-row-btn" :aria-label="t('common.actions')" :data-testid="`${testid}-more`" @click="open = item">
          <i class="pi pi-ellipsis-v"></i>
        </button>
      </div>
    </div>
    <p v-else class="ph-empty" :data-testid="`${testid}-empty`">{{ emptyText || t("common.noData") }}</p>
    <button v-if="addLabel" type="button" class="ph-fab" :aria-label="addLabel" :data-testid="`${testid}-add`" @click="emit('add')">
      <i class="pi pi-plus"></i>
    </button>
    <Drawer :visible="!!open" position="bottom" class="ph-drawer !h-auto" :header="open ? row(open).title : ''" @update:visible="(v: boolean) => !v && (open = null)">
      <div v-if="open" class="ph-actions" :data-testid="`${testid}-actions`">
        <button
          v-for="a in actionsFor(open)"
          :key="a.label"
          type="button"
          class="ph-action"
          :class="{ 'ph-action-danger': a.danger }"
          @click="run(a)"
        >
          <i :class="a.icon"></i>{{ a.label }}
        </button>
      </div>
    </Drawer>
  </div>
</template>

<script setup lang="ts" generic="T">
import { computed, ref, shallowRef } from "vue";
import { useI18n } from "vue-i18n";
import Drawer from "primevue/drawer";
import { foldText } from "../../utils/text";

import type { PhoneRow, PhoneAction } from "./types";

const props = defineProps<{
  items: T[];
  testid: string;
  row: (item: T) => PhoneRow;
  keyOf: (item: T) => string | number;
  actions?: (item: T) => PhoneAction<T>[];
  /** Extra text the search looks in (besides the title and subtitle). */
  searchText?: (item: T) => string;
  searchLabel?: string;
  countLabel?: string;
  emptyText?: string;
  addLabel?: string;
}>();
const emit = defineEmits<{ open: [item: T]; add: [] }>();
const { t } = useI18n();

const query = ref("");
const shown = computed(() => {
  const q = foldText(query.value.trim());
  if (!q) return props.items;
  return props.items.filter((item) => {
    const r = props.row(item);
    return foldText(`${r.title} ${r.subtitle || ""} ${props.searchText?.(item) || ""}`).includes(q);
  });
});
const actionsFor = (item: T) => props.actions?.(item) || [];
const initials = (title: string) =>
  String(title || "").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toLocaleUpperCase("el") || "·";

const open = shallowRef<T | null>(null);
const run = (a: PhoneAction<T>) => {
  const item = open.value;
  open.value = null;
  if (item) a.run(item);
};
</script>
