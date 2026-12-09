<template>
  <!-- ===== TOOLBAR ===== -->
  <div
    class="relative flex flex-wrap items-center justify-between gap-3 px-4 md:px-6 border-b border-gray-100 bg-white flex-shrink-0"
    :class="isPhone ? 'py-2' : 'py-3'"
    data-w="cal-toolbar"
    data-testid="calendar-toolbar"
  >
    <!-- PHONE set to the classic look (WEB_REDESIGN_PLAN.md step 9b), as
         before the phone design: month title, search, menu -->
    <div
      v-if="isPhone"
      class="flex items-center justify-between w-full gap-2"
    >
      <div class="relative">
        <button
          @click.stop="toggleDatePicker"
          class="flex items-center gap-1.5 text-lg font-bold text-gray-900 select-none"
        >
          {{ mobileMonthTitle }}
          <i
            v-if="!calendarDocked"
            class="pi pi-chevron-down text-xs text-gray-400"
          ></i>
        </button>
        <div
          v-if="showDatePicker"
          @click.stop
          class="absolute top-full left-0 mt-2 z-50 bg-white rounded-xl shadow-lg border border-gray-100 overflow-hidden"
        >
          <div class="flex justify-end px-2 pt-2">
            <button
              @click="dockCalendar(true)"
              class="w-7 h-7 rounded-md flex items-center justify-center text-gray-400 hover:text-[var(--p-primary-600)] hover:bg-[var(--p-primary-50)]"
              v-tooltip.bottom="t('scheduler.dockCalendar')"
              :aria-label="t('scheduler.dockCalendar')"
              data-testid="dock-calendar"
            >
              <i class="pi pi-thumbtack text-sm"></i>
            </button>
          </div>
          <DatePicker
            inline
            v-model="pickerDate"
            dateFormat="dd/mm/yy"
            :minDate="isStaffRole ? todayDate : undefined"
            @date-select="onDatePicked"
          />
        </div>
      </div>
      <div class="flex items-center gap-1">
        <button
          @click="calendarApi?.today()"
          class="px-2.5 py-1.5 text-xs font-bold text-[var(--p-primary-700)] bg-[var(--p-primary-50)] rounded-lg"
        >
          {{ t("scheduler.mobile.today") }}
        </button>
        <button
          v-if="!isStaffRole"
          @click="clientSearchVisible = true"
          class="w-10 h-10 flex items-center justify-center rounded-lg text-[var(--p-primary-600)]"
          :aria-label="t('clientSearch.button')"
        >
          <i class="pi pi-search text-lg"></i>
        </button>
        <button
          @click.stop="
            mobileMenuOpen = !mobileMenuOpen;
            showDatePicker = false;
          "
          class="w-10 h-10 flex items-center justify-center rounded-lg text-gray-600"
          :class="mobileMenuOpen ? 'bg-gray-100' : ''"
          :aria-label="t('scheduler.mobile.menu')"
        >
          <i class="pi pi-ellipsis-v text-lg"></i>
        </button>
      </div>
    </div>

    <!-- LEFT: Navigation -->
    <div v-if="!isPhone" class="flex items-center gap-2">
      <button
        @click="canGoPrev && calendarApi?.prev()"
        :disabled="!canGoPrev"
        data-w="round"
        class="p-2 rounded-lg hover:bg-gray-100 text-gray-500 hover:text-gray-800 transition-colors disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-transparent"
        :title="t('scheduler.nav.previous')"
      >
        <i class="pi pi-chevron-left text-sm"></i>
      </button>
      <button
        @click="calendarApi?.today()"
        data-w="pill"
        class="px-3 py-1.5 text-xs font-bold text-[var(--p-primary-700)] bg-[var(--p-primary-50)] hover:bg-[var(--p-primary-100)] rounded-lg transition-colors"
      >
        {{ t("scheduler.nav.today") }}
      </button>
      <button
        @click="calendarApi?.next()"
        data-w="round"
        class="p-2 rounded-lg hover:bg-gray-100 text-gray-500 hover:text-gray-800 transition-colors"
        :title="t('scheduler.nav.next')"
      >
        <i class="pi pi-chevron-right text-sm"></i>
      </button>
      <div class="relative">
        <button
          @click.stop="toggleDatePicker"
          data-w="cal-title"
          data-testid="calendar-title"
          class="flex items-center gap-1 text-sm md:text-base font-bold text-gray-800 min-w-[120px] md:min-w-[180px] select-none hover:text-[var(--p-primary-700)] transition-colors"
        >
          {{ currentTitle }}
          <i
            v-if="!calendarDocked"
            class="pi pi-chevron-down text-[10px] text-gray-400"
          ></i>
        </button>
        <div
          v-if="showDatePicker"
          @click.stop
          class="absolute top-full left-0 mt-2 z-50 bg-white rounded-xl shadow-lg border border-gray-100 overflow-hidden"
        >
          <div class="flex justify-end px-2 pt-2">
            <button
              @click="dockCalendar(true)"
              class="w-7 h-7 rounded-md flex items-center justify-center text-gray-400 hover:text-[var(--p-primary-600)] hover:bg-[var(--p-primary-50)]"
              v-tooltip.bottom="t('scheduler.dockCalendar')"
              :aria-label="t('scheduler.dockCalendar')"
              data-testid="dock-calendar"
            >
              <i class="pi pi-thumbtack text-sm"></i>
            </button>
          </div>
          <DatePicker
            inline
            v-model="pickerDate"
            dateFormat="dd/mm/yy"
            :minDate="isStaffRole ? todayDate : undefined"
            @date-select="onDatePicked"
          />
        </div>
      </div>
    </div>

    <!-- RIGHT: Controls (on classic phones: the ⋮ menu panel) -->
    <div
      v-show="!isPhone || mobileMenuOpen"
      @click.stop
      class="flex items-center gap-2 flex-wrap"
      :class="
        isPhone
          ? 'absolute right-2 top-full mt-1 z-50 w-[min(20rem,calc(100vw-1rem))] bg-white rounded-xl shadow-lg border border-gray-100 p-3 flex-col !items-stretch'
          : ''
      "
    >
      <!-- Status Filter: three buttons in «Κλασική», one dropdown «Όλα ▾» in
           the new design (docs/redesign/WEB_REDESIGN_PLAN.md step 3). -->
      <Select
        v-if="newDesign"
        v-model="statusFilter"
        :options="statusFilterOptions"
        optionLabel="label"
        optionValue="value"
        :aria-label="t('scheduler.filter.label')"
        class="p-inputtext-sm"
        data-w="pill-select"
        data-testid="status-filter"
      />
      <div v-else class="flex items-center bg-gray-100 rounded-lg p-0.5 gap-0.5" data-testid="status-buttons">
        <button
          v-for="opt in statusFilterOptions"
          :key="opt.value"
          @click="statusFilter = opt.value"
          :class="
            statusFilter === opt.value
              ? 'bg-white shadow-sm text-gray-900 font-semibold'
              : 'text-gray-500 hover:text-gray-700'
          "
          class="px-2.5 py-1.5 rounded-md text-xs font-medium transition-all whitespace-nowrap"
        >
          <i v-if="opt.icon" :class="opt.icon + ' mr-1 text-[10px]'"></i>
          {{ opt.label }}
        </button>
      </div>

      <!-- Week and month: whose calendar (useCalendarFocus.ts). Therapists only see their own. -->
      <Select
        v-if="focusViews && !isStaffRole"
        :modelValue="focus"
        :options="focusOptions"
        optionLabel="label"
        optionValue="value"
        optionGroupLabel="label"
        optionGroupChildren="items"
        filter
        :aria-label="t('scheduler.focus.label')"
        class="min-w-[12rem] p-inputtext-sm"
        data-w="pill-select"
        data-testid="calendar-focus"
        @update:modelValue="setFocus"
      />

      <!-- View Toggle -->
      <div class="flex items-center bg-gray-100 rounded-lg p-0.5 gap-0.5" data-w="seg">
        <button
          v-for="view in viewOptions"
          :key="view.value"
          @click="changeView(view.value)"
          :class="
            currentView === view.value
              ? 'bg-white shadow-sm text-gray-900 font-semibold'
              : 'text-gray-500 hover:text-gray-700'
          "
          class="px-3 py-1.5 rounded-md text-xs font-medium transition-all"
        >
          {{ view.label }}
        </button>
      </div>

      <!-- Phone: staff who are off or on leave are hidden unless asked for -->
      <label
        v-if="isPhone && currentView !== 'dayGridMonth' && !inRoomsView"
        class="flex items-center justify-between gap-3 text-xs font-medium text-gray-600"
      >
        {{ t("scheduler.showAllStaff") }}
        <ToggleSwitch
          :modelValue="showAllStaff"
          data-testid="show-all-staff"
          @update:modelValue="setShowAllStaff"
        />
      </label>

      <!-- Zoom -->
      <div
        class="items-center bg-gray-100 rounded-lg p-0.5"
        :class="isPhone ? 'flex self-start' : 'hidden sm:flex'"
        data-w="seg"
      >
        <button
          @click="zoomOut"
          class="p-1.5 rounded-md text-gray-500 hover:bg-white hover:shadow-sm hover:text-gray-800 transition-all"
          :title="t('scheduler.nav.zoomOut')"
        >
          <i class="pi pi-minus text-xs"></i>
        </button>
        <span class="text-xs font-medium text-gray-400 px-1.5">{{
          t("scheduler.zoom")
        }}</span>
        <button
          @click="zoomIn"
          class="p-1.5 rounded-md text-gray-500 hover:bg-white hover:shadow-sm hover:text-gray-800 transition-all"
          :title="t('scheduler.nav.zoomIn')"
        >
          <i class="pi pi-plus text-xs"></i>
        </button>
      </div>

      <ColorModelToggle v-if="settings.isStaff" />

      <!-- Client search -->
      <button
        v-if="!isPhone && !isStaffRole"
        @click="clientSearchVisible = true"
        data-w="primary"
        class="flex items-center gap-1.5 bg-[var(--p-primary-color)] hover:brightness-105 text-white px-3 md:px-4 py-2 rounded-lg text-xs font-bold shadow-sm active:scale-95 transition-all flex-shrink-0"
      >
        <i class="pi pi-search text-xs"></i>
        <span class="hidden sm:inline">{{ t("clientSearch.button") }}</span>
      </button>

      <!-- Staff or Rooms columns (docs/rooms/ROOMS_PLAN.md), once the shop has rooms. -->
      <div
        v-if="hasRooms && currentView === 'resourceTimeGridDay'"
        class="flex items-center bg-gray-100 rounded-lg p-0.5 flex-shrink-0"
        role="group"
        data-w="seg"
        :aria-label="t('scheduler.rooms.switchLabel')"
        data-testid="calendar-mode"
      >
        <button
          v-for="mode in (['staff', 'rooms'] as const)"
          :key="mode"
          type="button"
          class="px-2.5 py-1.5 rounded-md text-xs font-semibold transition-all"
          :class="calendarMode === mode ? 'bg-white shadow-sm text-gray-900' : 'text-gray-500 hover:text-gray-800'"
          :aria-pressed="calendarMode === mode"
          :data-testid="`calendar-mode-${mode}`"
          @click="setCalendarMode(mode)"
        >
          <i class="pi mr-1 text-[11px]" :class="mode === 'staff' ? 'pi-users' : 'pi-home'"></i>{{ t(mode === "staff" ? "scheduler.rooms.staffView" : "scheduler.rooms.roomsView") }}
        </button>
      </div>

      <!-- Secondary: Swap + Reorder -->
      <div class="flex items-center gap-1">
        <!-- Staff who are off or on leave are hidden unless asked for (phones: the ⋮ menu). -->
        <button
          v-if="!isPhone && currentView !== 'dayGridMonth' && !inRoomsView"
          @click="setShowAllStaff(!showAllStaff)"
          data-w="iconbtn"
          class="p-2 rounded-lg border transition-colors flex-shrink-0"
          :class="showAllStaff ? 'border-[var(--p-primary-color)] bg-[var(--p-primary-50)] text-[var(--p-primary-700)]' : 'border-gray-200 text-gray-500 hover:bg-gray-50 hover:text-gray-800'"
          :title="t('scheduler.showAllStaff')"
          :aria-pressed="showAllStaff"
          data-testid="show-all-staff-button"
        >
          <i class="pi pi-users text-sm"></i>
        </button>
        <!-- The waitlist (front desk and admins; hidden by Ctrl+1); its number: the waiting clients who can be booked now. -->
        <!-- New design: a pill with the name and the number. -->
        <button
          v-if="showWaitlist && newDesign"
          @click="waitlistPanel = true"
          data-w="iconbtn"
          class="relative flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-sm font-semibold flex-shrink-0"
          :title="waitlistCount ? `${t('waitlist.title')}: ${t('waitlist.countTitle', { n: waitlistCount })}` : t('waitlist.title')"
          data-testid="waitlist-button"
        >
          <i class="pi pi-clock text-sm"></i>
          {{ t("waitlist.title") }}
          <span v-if="waitlistCount" class="w-waitlist-count" data-testid="waitlist-count">{{ waitlistCount }}</span>
        </button>
        <button
          v-else-if="showWaitlist"
          @click="waitlistPanel = true"
          class="relative p-2 rounded-lg border border-gray-200 text-gray-500 hover:bg-gray-50 hover:text-gray-800 transition-colors flex-shrink-0"
          :title="waitlistCount ? `${t('waitlist.title')}: ${t('waitlist.countTitle', { n: waitlistCount })}` : t('waitlist.title')"
          data-testid="waitlist-button"
        >
          <i class="pi pi-list text-sm"></i>
          <span
            v-if="waitlistCount"
            class="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[var(--p-primary-color)] text-white text-[10px] font-bold flex items-center justify-center"
            data-testid="waitlist-count"
            >{{ waitlistCount }}</span
          >
        </button>
        <button
          v-if="!isStaffRole"
          @click="openSwapDialog"
          data-w="iconbtn"
          class="p-2 rounded-lg border border-gray-200 text-gray-500 hover:bg-gray-50 hover:text-gray-800 transition-colors flex-shrink-0"
          :title="t('scheduler.nav.swap')"
        >
          <i class="pi pi-arrow-right-arrow-left text-sm"></i>
        </button>
        <button
          @click="reorderDialogVisible = true"
          data-w="iconbtn"
          class="p-2 rounded-lg border border-gray-200 text-gray-500 hover:bg-gray-50 hover:text-gray-800 transition-colors flex-shrink-0"
          :title="t('scheduler.nav.reorderStaff')"
        >
          <i class="pi pi-sort-alt text-sm"></i>
        </button>
        <button
          @click="toggleFitStaff"
          data-w="iconbtn"
          :aria-pressed="fitStaff"
          :class="
            fitStaff
              ? 'bg-[var(--p-primary-50)] border-[var(--p-primary-200)] text-[var(--p-primary-600)]'
              : 'border-gray-200 text-gray-500 hover:bg-gray-50 hover:text-gray-800'
          "
          class="p-2 rounded-lg border transition-colors flex-shrink-0"
          :title="fitStaff ? 'Scroll mode' : 'Fit all staff in view'"
        >
          <i
            :class="fitStaff ? 'pi pi-arrows-h' : 'pi pi-expand'"
            class="text-sm"
          ></i>
        </button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
// The calendar's toolbar on a computer: dates and navigation, the status filter, the view, zoom, client search, swap and staff order.
// The phone design has SchedulerPhoneHeader.vue; a phone set to the classic look gets this toolbar's compact bar and ⋮ menu, as before.
import ColorModelToggle from "../../components/ColorModelToggle.vue";
import { useScheduler } from "./context";
import { useWaitlist } from "../../composables/useWaitlist";
import { useWebDesign } from "../../composables/useWebDesign";

const {
  reorderDialogVisible, settings, isStaffRole, showWaitlist, clientSearchVisible, currentTitle, currentView, todayDate, canGoPrev,
  fitStaff, toggleFitStaff, statusFilter, statusFilterOptions, viewOptions, calendarApi, openSwapDialog, t,
  isPhone, mobileMenuOpen, mobileMonthTitle, showDatePicker, pickerDate, calendarDocked, dockCalendar, toggleDatePicker,
  onDatePicked, showAllStaff, setShowAllStaff, zoomIn, zoomOut, changeView,
  hasRooms, calendarMode, setCalendarMode, inRoomsView, focus, setFocus, focusOptions, focusViews,
} = useScheduler();
// The waitlist panel and its count (see composables/useWaitlist.ts).
const { panelVisible: waitlistPanel, count: waitlistCount } = useWaitlist();
const newDesign = useWebDesign();
</script>
