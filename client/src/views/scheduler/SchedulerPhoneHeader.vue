<template>
  <!-- Phones (design B): the calendar's dark header — the day, a greeting
       for a therapist (else «Το πρόγραμμα»), the week strip (swipe for the
       next or previous week) and the buttons: client search, the waitlist
       and the ⋮ menu. Tapping the date opens a month to jump to any day. -->
  <!-- Scrolled down (headerCompact): a slim bar of the date, the week strip
       in one row and ⋮ (the fold's look is in scheduler.css). -->
  <PhoneHeader :title="phoneTitle" :eyebrow="''" :class="{ 'ph-cal-compact': headerCompact }" :data-compact="headerCompact || undefined">
    <template #right>
      <button v-if="!isStaffRole" type="button" class="ph-icon-btn ph-cal-folds" :aria-label="t('clientSearch.button')" data-testid="phone-cal-search" @click="clientSearchVisible = true">
        <i class="pi pi-search text-[15px]"></i>
      </button>
      <button v-if="showWaitlist" type="button" class="ph-icon-btn ph-cal-folds relative" :aria-label="t('waitlist.title')" data-testid="waitlist-button" @click="waitlistPanel = true">
        <i class="pi pi-list text-[15px]"></i>
        <span v-if="waitlistCount" class="ph-cal-badge" data-testid="waitlist-count">{{ waitlistCount }}</span>
      </button>
      <span class="ph-cal-folds"><StaffNotificationBell phone /></span>
      <button type="button" class="ph-icon-btn" :aria-label="t('scheduler.mobile.menu')" data-testid="phone-cal-menu" @click="menuOpen = true">
        <i class="pi pi-ellipsis-v text-[15px]"></i>
      </button>
    </template>
    <template #eyebrow>
      <button type="button" class="ph-cal-date" data-testid="phone-cal-date" @click="monthOpen = true">
        {{ dayTitle }} <i class="pi pi-chevron-down text-[9px]"></i>
      </button>
    </template>
    <div class="ph-cal-week" @touchstart.passive="onStripTouchStart" @touchend="onStripTouchEnd" data-testid="phone-week">
      <button
        v-for="d in weekStrip"
        :key="d.key"
        type="button"
        :disabled="d.disabled"
        :aria-pressed="d.selected"
        :class="{ on: d.selected, today: d.today }"
        @click="goToDay(d.date)"
      >
        <span>{{ d.letter }}</span><b>{{ d.day }}</b>
      </button>
    </div>
  </PhoneHeader>

  <!-- Any day: a month in a sheet. -->
  <Drawer v-model:visible="monthOpen" position="bottom" class="ph-drawer !h-auto" :showCloseIcon="false" :header="t('scheduler.phone.pickDay')">
    <DatePicker
      inline
      :modelValue="viewDate"
      :minDate="isStaffRole ? todayDate : undefined"
      class="w-full"
      @update:modelValue="(d: any) => { monthOpen = false; d && goToDay(d); }"
    />
  </Drawer>

  <!-- The ⋮ menu: what the computer's toolbar has, for phones. -->
  <Drawer v-model:visible="menuOpen" position="bottom" class="ph-drawer !h-auto" :showCloseIcon="false" :header="t('scheduler.mobile.menu')">
    <div class="space-y-4 pb-2" data-testid="phone-cal-menu-sheet">
      <div>
        <div class="ph-label mb-2">{{ t("scheduler.phone.show") }}</div>
        <div class="ph-seg">
          <button v-for="opt in statusFilterOptions" :key="opt.value" type="button" :aria-pressed="statusFilter === opt.value" @click="statusFilter = opt.value">
            {{ opt.label }}
          </button>
        </div>
      </div>
      <div v-if="phoneView !== 'list'" class="flex items-center justify-between gap-3 min-h-[44px] text-[14px]">
        <span>{{ t("scheduler.phone.columns") }}<small class="block text-[12px] text-[var(--ph-muted)]">{{ t("scheduler.phone.pinchHint") }}</small></span>
        <div class="flex items-center gap-2">
          <button type="button" class="ph-icon-btn !bg-[var(--ph-cream)] !text-[var(--ph-ink)] !border-[var(--ph-line)]" :disabled="phoneColumns <= MIN_COLUMNS" :aria-label="t('scheduler.phone.fewer')" data-testid="columns-fewer" @click="setPhoneColumns(phoneColumns - 1)"><i class="pi pi-minus text-xs"></i></button>
          <b class="w-6 text-center" data-testid="columns-count">{{ phoneColumns }}</b>
          <button type="button" class="ph-icon-btn !bg-[var(--ph-cream)] !text-[var(--ph-ink)] !border-[var(--ph-line)]" :disabled="phoneColumns >= MAX_COLUMNS" :aria-label="t('scheduler.phone.more')" data-testid="columns-more" @click="setPhoneColumns(phoneColumns + 1)"><i class="pi pi-plus text-xs"></i></button>
        </div>
      </div>
      <label v-if="phoneView !== 'rooms'" class="flex items-center justify-between gap-3 min-h-[44px] text-[14px]">
        {{ t("scheduler.showAllStaff") }}
        <ToggleSwitch :modelValue="showAllStaff" data-testid="show-all-staff" @update:modelValue="setShowAllStaff" />
      </label>
      <div class="grid gap-2" :class="isStaffRole ? 'grid-cols-1' : 'grid-cols-2'">
        <button type="button" class="ph-btn ph-btn-ghost !min-h-[46px] !text-[12px]" @click="menuOpen = false; reorderDialogVisible = true">
          <i class="pi pi-sort-alt"></i>{{ t("scheduler.nav.reorderStaff") }}
        </button>
        <button v-if="!isStaffRole" type="button" class="ph-btn ph-btn-ghost !min-h-[46px] !text-[12px]" @click="menuOpen = false; openSwapDialog()">
          <i class="pi pi-arrow-right-arrow-left"></i>{{ t("scheduler.nav.swap") }}
        </button>
      </div>
    </div>
  </Drawer>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import Drawer from "primevue/drawer";
import DatePicker from "primevue/datepicker";
import ToggleSwitch from "primevue/toggleswitch";
import PhoneHeader from "../../components/phone/PhoneHeader.vue";
import StaffNotificationBell from "../../components/StaffNotificationBell.vue";
import { useScheduler } from "./context";
import { useWaitlist } from "../../composables/useWaitlist";

const {
  t, isStaffRole, showWaitlist, clientSearchVisible, weekStrip, goToDay, onStripTouchStart, onStripTouchEnd, viewDate, todayDate, dateLocale,
  statusFilter, statusFilterOptions, showAllStaff, setShowAllStaff, reorderDialogVisible, openSwapDialog, phoneTitle, phoneView,
  headerCompact, phoneColumns, setPhoneColumns, MIN_COLUMNS, MAX_COLUMNS,
} = useScheduler();
const { panelVisible: waitlistPanel, count: waitlistCount } = useWaitlist();

const menuOpen = ref(false);
const monthOpen = ref(false);
// «Σάββατο 28 Νοεμβρίου»
const dayTitle = computed(() => viewDate.value.toLocaleDateString(dateLocale.value, { weekday: "long", day: "numeric", month: "long" }));
</script>

<style scoped>
.ph-cal-date {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 28px;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: rgba(246, 241, 234, 0.7);
}
.ph-cal-week {
  position: relative;
  display: flex;
  gap: 4px;
  padding: 12px 12px 0;
}
.ph-cal-week button {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  min-height: 52px;
  padding: 6px 0 7px;
  border-radius: 14px;
  font-size: 10.5px;
  letter-spacing: 0.05em;
  color: rgba(246, 241, 234, 0.6);
}
.ph-cal-week b {
  font-size: 17px;
  font-weight: 500;
  color: var(--ph-cream);
  letter-spacing: 0;
}
.ph-cal-week button.today:not(.on) b {
  text-decoration: underline;
  text-decoration-color: var(--ph-accent);
  text-underline-offset: 4px;
}
.ph-cal-week button.on {
  background: var(--ph-cream);
  color: var(--ph-muted);
}
.ph-cal-week button.on b {
  color: var(--ph-ink);
}
.ph-cal-week button:disabled {
  opacity: 0.3;
}
.ph-cal-badge {
  position: absolute;
  top: -4px;
  right: -4px;
  min-width: 18px;
  height: 18px;
  padding: 0 4px;
  border-radius: 999px;
  background: var(--ph-accent);
  color: #fff;
  font-size: 10px;
  font-weight: 700;
  display: grid;
  place-items: center;
}
</style>
