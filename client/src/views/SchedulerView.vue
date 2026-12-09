<template>
  <div :class="isPhone ? 'ph-cal' : 'flex flex-col h-[calc(100vh-48px)] bg-white'" @click="closeMenus">
    <SchedulerToolbar v-if="!isPhone" />
    <SchedulerDayStrip v-if="!isPhone" />
    <!-- Phones (design B, docs/mobile/MOBILE_PLAN.md steps 3–4): the dark
         header with the week, then a sheet with the list or the columns. -->
    <SchedulerPhoneHeader v-if="isPhone" />

    <div :class="isPhone ? 'ph-cal-sheet' : 'contents'">
    <div v-if="isPhone" class="ph-cal-bar">
      <div class="ph-seg flex-1" role="group" :aria-label="t('scheduler.phone.viewLabel')" data-testid="phone-view">
        <button type="button" :aria-pressed="phoneView === 'list'" data-testid="phone-view-list" @click="setPhoneView('list')">{{ t("scheduler.phone.list") }}</button>
        <button type="button" :aria-pressed="phoneView === 'staff'" data-testid="phone-view-staff" @click="setPhoneView('staff')">{{ t("scheduler.phone.staff") }}</button>
        <button v-if="hasRooms" type="button" :aria-pressed="phoneView === 'rooms'" data-testid="phone-view-rooms" @click="setPhoneView('rooms')">{{ t("scheduler.phone.rooms") }}</button>
      </div>
    </div>
    <SchedulerAgenda v-if="isPhone && phoneView === 'list'" class="ph-cal-list" />

    <div
      v-show="!isPhone || phoneView !== 'list'"
      class="flex-grow flex min-h-0"
      :class="isPhone ? ['ph-cal-grid', `ph-cols-${phoneColumns}`] : []"
      :data-testid="isPhone ? 'phone-grid' : undefined"
      @touchstart.passive="isPhone && onGridTouchStart($event)"
      @touchmove.passive="isPhone && onGridTouchMove($event)"
      @touchend.passive="isPhone && onGridTouchEnd()"
    >
      <SchedulerDockedCalendar />

      <!-- ===== CALENDAR AREA ===== -->
      <div class="flex-1 min-w-0 overflow-auto relative">
        <!-- Loading overlay -->
        <transition name="fade">
          <div
            v-if="isFetching"
            class="absolute inset-0 z-10 bg-white/60 backdrop-blur-[1px] flex items-center justify-center pointer-events-none"
          >
            <div
              class="flex items-center gap-2 bg-white rounded-full px-4 py-2 shadow-md border border-gray-100"
            >
              <i
                class="pi pi-spin pi-spinner text-[var(--p-primary-color)]"
              ></i>
              <span class="text-xs font-medium text-gray-500">{{
                t("common.loading")
              }}</span>
            </div>
          </div>
        </transition>

        <FullCalendar
          v-if="calendarResources.length > 0"
          ref="fullCalendar"
          :options="calendarOptions"
          :style="{ '--slot-row-height': `${slotRowHeight}px` }"
          class="h-full w-full"
        />
        <!-- Everyone's week: the summary grid over the calendar. -->
        <SchedulerWeekSummary v-if="showWeekSummary && calendarResources.length > 0" />

        <!-- Empty state -->
        <div
          v-else
          class="h-full flex flex-col items-center justify-center bg-gray-50/50"
        >
          <div
            class="p-10 bg-white rounded-2xl shadow-sm text-center border border-gray-100 max-w-sm"
          >
            <div
              class="w-16 h-16 bg-[var(--p-primary-50)] text-[var(--p-primary-600)] rounded-full flex items-center justify-center mx-auto mb-4"
            >
              <i class="pi pi-users text-2xl"></i>
            </div>
            <h3 class="text-lg font-bold text-gray-900 mb-2">
              {{ t("scheduler.noStaff.title") }}
            </h3>
            <p class="text-sm text-gray-500 mb-6">
              {{ t("scheduler.noStaff.text") }}
            </p>
            <a
              v-if="!isStaffRole"
              href="/app/staff"
              class="inline-flex items-center gap-2 bg-[var(--p-primary-color)] text-white px-5 py-2.5 rounded-xl text-sm font-bold hover:brightness-105 transition-all"
            >
              <i class="pi pi-plus text-xs"></i>
              {{ t("scheduler.noStaff.addStaff") }}
            </a>
          </div>
        </div>
      </div>
    </div>

    </div>
    <!-- Phones: a booking tapped, in a sheet first (step 5). -->
    <BookingSheet v-if="isPhone" :event="phoneSheetEvent" @close="closeSheet" @edit="sheetEdit" @pay="sheetPay" @client="sheetClient" />
    <!-- Phones: a new booking at the next quarter hour (front desk). -->
    <button v-if="isPhone && !isStaffRole" type="button" class="ph-cal-fab" :aria-label="t('scheduler.phone.newBooking')" data-testid="phone-new-booking" @click="newBookingNow">
      <i class="pi pi-plus"></i>
    </button>

    <!-- The calendar's own questions (moving or resizing a card, the waiting
         list, the quick profile). The booking dialog asks in its own box. -->
    <ConfirmDialog />

    <BookingDialog
      v-model:visible="dialogVisible"
      :appointment="selectedAppointment"
      :services="calendarStore.services"
      :staff="calendarStore.resources"
      :allProducts="calendarStore.products"
      :timeOff="calendarStore.timeOff"
      :workingHours="calendarStore.workingHours"
      :shopMinTime="shopSlotMinTime"
      :shopMaxTime="shopSlotMaxTime"
      @save="onBookingSaved"
      @refresh="handleRefresh"
      @open-appointment="selectedAppointment = $event"
      @freed="refreshWaitlist"
    />
    <WaitlistPanel v-if="showWaitlist" @book="openFromWaitlist" />
    <AppointmentSwapDialog
      v-model:visible="swapDialogVisible"
      :appointments="calendarStore.events"
      :staff="calendarStore.resources"
      @swap="handleSwap"
    />

    <AppointmentHoverCard
      v-if="hoveredAppointment && hoverAnchorRect"
      :appointment="hoveredAppointment"
      :anchor-rect="hoverAnchorRect"
    />

    <ClientSearchDialog
      v-model:visible="clientSearchVisible"
      @select="onClientSelected"
    />
    <ClientQuickProfileDialog
      v-model:visible="quickProfileVisible"
      :clientId="quickProfileClientId"
      @book="onBookForClient"
      @openFull="onOpenFullProfile"
      @changed="handleSave"
      :reloadKey="quickProfileReloadKey"
      @openAppointment="openFromQuickProfile"
    />
    <ClientProfileDialog
      v-model:visible="fullProfileVisible"
      :clientId="quickProfileClientId"
      :initialTab="fullProfileTab"
      @refresh="handleRefresh"
    />
  </div>

  <StaffReorderDialog
    v-model:visible="reorderDialogVisible"
    :staff-list="calendarStore.resources"
    @save="handleReorderSave"
  />
</template>

<script setup lang="ts">
// The calendar: staff columns with their bookings, time off and working
// hours, on a day, a week or a month. Its parts live in scheduler/ (state,
// phone layout, docked calendar, what the grid shows, the hover card, zoom,
// moving bookings, live reload and FullCalendar's options); this file puts
// them together and draws the page.
import BookingDialog from "../components/BookingDialog.vue";
import AppointmentSwapDialog from "../components/AppointmentSwapDialog.vue";
import ClientSearchDialog from "../components/ClientSearchDialog.vue";
import ClientQuickProfileDialog from "../components/ClientQuickProfileDialog.vue";
import ClientProfileDialog from "../components/ClientProfileDialog.vue";
import StaffReorderDialog from "../components/StaffReorderDialog.vue";
import AppointmentHoverCard from "../components/AppointmentHoverCard.vue";
import FullCalendar from "@fullcalendar/vue3";
import "./scheduler/scheduler.css";
import { provide } from "vue";
import SchedulerToolbar from "./scheduler/SchedulerToolbar.vue";
import SchedulerDayStrip from "./scheduler/SchedulerDayStrip.vue";
import SchedulerPhoneHeader from "./scheduler/SchedulerPhoneHeader.vue";
import SchedulerAgenda from "./scheduler/SchedulerAgenda.vue";
import BookingSheet from "../components/booking/BookingSheet.vue";
import SchedulerDockedCalendar from "./scheduler/SchedulerDockedCalendar.vue";
import { SchedulerKey } from "./scheduler/context";
import { onMounted, onUnmounted, watch } from "vue";
import WaitlistPanel from "../components/waitlist/WaitlistPanel.vue";
import { useWaitlist } from "../composables/useWaitlist";
import { useSchedulerCore } from "./scheduler/useSchedulerCore";
import { useSchedulerPhone } from "./scheduler/useSchedulerPhone";
import { useDockedCalendar } from "./scheduler/useDockedCalendar";
import { useCalendarData } from "./scheduler/useCalendarData";
import { useHoverCard } from "./scheduler/useHoverCard";
import { useSchedulerZoom } from "./scheduler/useSchedulerZoom";
import { useCalendarMoves } from "./scheduler/useCalendarMoves";
import { useLiveReload } from "./scheduler/useLiveReload";
import { useCalendarOptions } from "./scheduler/useCalendarOptions";
import { usePhoneCalendar } from "./scheduler/usePhoneCalendar";
import { useCalendarFocus } from "./scheduler/useCalendarFocus";
import SchedulerWeekSummary from "./scheduler/SchedulerWeekSummary.vue";

// Each part gets what the parts before it made.
const core = useSchedulerCore();
const phone = useSchedulerPhone({ ...core });
const docked = useDockedCalendar({ ...core, ...phone });
const data0 = useCalendarData({ ...core, ...phone, ...docked });
// The week and month views' person or summary (useCalendarFocus.ts), with the data.
const data = { ...data0, ...useCalendarFocus({ ...core, ...phone, ...docked, ...data0 }) };
const hover = useHoverCard({ ...core, ...phone, ...docked, ...data });
const zoom = useSchedulerZoom({ ...core, ...phone, ...docked, ...data, ...hover });
const moves = useCalendarMoves({ ...core, ...phone, ...docked, ...data, ...hover, ...zoom });
const live = useLiveReload({ ...core, ...phone, ...docked, ...data, ...hover, ...zoom, ...moves });
const options = useCalendarOptions({ ...core, ...phone, ...docked, ...data, ...hover, ...zoom, ...moves, ...live });
const phoneCal = usePhoneCalendar({ ...core, ...phone, ...docked, ...data, ...hover, ...zoom, ...moves, ...live, ...options });
provide(SchedulerKey, { ...core, ...phone, ...docked, ...data, ...hover, ...zoom, ...moves, ...live, ...options, ...phoneCal });

// isPhone in this template is the phone design (not on a phone set to the
// classic look, which gets the toolbar and the day strip as before).
const {
  reorderDialogVisible, calendarStore, isStaffRole, showWaitlist, dialogVisible, clientSearchVisible, quickProfileVisible, quickProfileClientId, fullProfileVisible,
  fullProfileTab, swapDialogVisible, selectedAppointment, fullCalendar, isFetching, shopSlotMinTime, shopSlotMaxTime, handleSwap,
  handleReorderSave, handleSave, handleRefresh, onClientSelected, onBookForClient, quickProfileReloadKey, openFromQuickProfile, onOpenFullProfile,
  t, calendarResources, hoveredAppointment, hoverAnchorRect, slotRowHeight, closeMenus, calendarOptions, showWeekSummary,
  phoneDesign: isPhone, hasRooms, phoneView, setPhoneView, newBookingNow, phoneColumns, onGridTouchStart, onGridTouchMove, onGridTouchEnd,
  phoneSheetEvent, closeSheet, sheetEdit, sheetPay, sheetClient,
} = { ...core, ...phone, ...docked, ...data, ...hover, ...zoom, ...moves, ...live, ...options, ...phoneCal };

// The waitlist (front desk and admins) and the times cancellations freed for
// it: loaded with the calendar, and again after a booking here (one booked
// from it leaves it; a cancelled one frees its time) or a change on another
// screen (bookings or the waitlist; see server.js), a burst of them at once.
const waitlist = useWaitlist();
let waitlistTimer: ReturnType<typeof setTimeout> | null = null;
const refreshWaitlist = () => {
  if (!showWaitlist.value) return;
  if (waitlistTimer) clearTimeout(waitlistTimer);
  waitlistTimer = setTimeout(() => {
    waitlistTimer = null;
    waitlist.refresh();
  }, 300);
};
// Ctrl+1 on: the panel closes; off again: the waitlist is loaded afresh.
watch(showWaitlist, (shown) => {
  if (shown) return waitlist.refresh();
  waitlist.panelVisible.value = false;
  waitlist.freedSlot.value = null;
});
onMounted(() => {
  if (isStaffRole.value) return;
  if (showWaitlist.value) waitlist.refresh();
  window.addEventListener("appointments-changed", refreshWaitlist);
  window.addEventListener("waitlist-changed", refreshWaitlist);
});
onUnmounted(() => {
  window.removeEventListener("appointments-changed", refreshWaitlist);
  window.removeEventListener("waitlist-changed", refreshWaitlist);
  if (waitlistTimer) clearTimeout(waitlistTimer);
});
const onBookingSaved = () => {
  handleSave();
  refreshWaitlist();
};
// A waitlist entry to book: the booking dialog opens filled in with it.
const openFromWaitlist = (seed: Record<string, any>) => {
  selectedAppointment.value = seed;
  dialogVisible.value = true;
};
</script>

<style scoped>
/* Phones (design B): the header, then a cream sheet over it that holds the
   view switch and the list or the columns; the tab bar floats over its
   bottom, so both leave room for it. */
.ph-cal {
  display: flex;
  flex-direction: column;
  height: 100vh;
  height: 100dvh;
  background: var(--ph-cream);
}
.ph-cal-sheet {
  position: relative;
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  margin-top: -26px;
  background: var(--ph-cream);
  border-radius: 26px 26px 0 0;
  padding-top: 14px;
  overflow: hidden;
}
.ph-cal-bar {
  display: flex;
  gap: 8px;
  padding: 0 14px 12px;
  flex: none;
}
.ph-cal-list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 0 14px calc(var(--ph-safe-bottom) + 172px);
}
/* The columns run to the bottom of the screen, under the floating tab bar,
   as the computer's calendar fills its window; the hours scroll on past
   their end so the last ones can be brought above the bar. */
.ph-cal-grid :deep(.fc-scrollgrid-section-body .fc-scroller) {
  padding-bottom: calc(var(--ph-safe-bottom) + 92px);
}
.ph-cal-fab {
  position: fixed;
  right: 20px;
  bottom: calc(var(--ph-safe-bottom) + 96px);
  z-index: 44;
  width: 58px;
  height: 58px;
  border-radius: 20px;
  background: var(--ph-ink);
  color: var(--ph-cream);
  display: grid;
  place-items: center;
  font-size: 20px;
  box-shadow: 0 12px 24px -10px rgba(42, 33, 27, 0.6);
}
</style>
