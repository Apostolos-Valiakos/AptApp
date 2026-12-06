<template>
  <!-- Everyone's week (useCalendarFocus.ts): staff as rows, the week's days
       across; each cell their bookings and hours that day. A click opens that
       day. Laid over the calendar, which keeps the dates and the arrows. -->
  <div class="absolute inset-0 z-[5] overflow-auto bg-white" data-testid="week-summary">
    <table class="w-full border-collapse text-sm">
      <thead class="sticky top-0 z-[1] bg-white">
        <tr>
          <th class="text-left font-semibold text-gray-500 px-3 py-2 border-b border-gray-100 min-w-[10rem]">{{ t("scheduler.focus.staff") }}</th>
          <th
            v-for="day in shownDays"
            :key="day"
            class="font-semibold px-2 py-2 border-b border-gray-100 text-center whitespace-nowrap"
            :class="day === today ? 'text-[var(--p-primary-700)]' : 'text-gray-500'"
          >
            <button type="button" class="hover:underline" :data-testid="`week-summary-day-${day}`" @click="openDay(day)">
              {{ formatDate(`${day}T12:00:00`, locale, "weekdayDayMonth") }}
            </button>
          </th>
          <th class="font-semibold text-gray-500 px-3 py-2 border-b border-gray-100 text-right">{{ t("scheduler.focus.weekTotal") }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="row in weekRows" :key="row.id" class="border-b border-gray-50" data-testid="week-summary-row">
          <th class="text-left font-medium text-gray-900 px-3 py-2">
            <button type="button" class="hover:underline text-left" :data-testid="`week-summary-staff-${row.id}`" @click="setFocus(row.id)">{{ row.name }}</button>
          </th>
          <td v-for="cell in row.cells" :key="cell.date" class="px-1 py-1 text-center">
            <button
              type="button"
              class="w-full rounded-lg py-2 transition-colors"
              :class="cell.bookings ? 'bg-[var(--p-primary-50)] hover:bg-[var(--p-primary-100)] text-gray-900' : 'text-gray-300 hover:bg-gray-50'"
              :data-testid="`week-summary-cell-${row.id}-${cell.date}`"
              @click="openDay(cell.date)"
            >
              <span v-if="cell.bookings" class="block font-semibold">{{ t("scheduler.focus.bookings", { n: cell.bookings }, cell.bookings) }}</span>
              <span v-if="cell.bookings" class="block text-xs text-gray-500">{{ hoursLabel(cell.minutes) }}</span>
              <span v-else>—</span>
            </button>
          </td>
          <td class="px-3 py-2 text-right whitespace-nowrap">
            <span class="font-semibold">{{ row.bookings }}</span>
            <span class="text-xs text-gray-500 ml-1">{{ hoursLabel(row.minutes) }}</span>
          </td>
        </tr>
      </tbody>
    </table>
    <p v-if="!weekRows.length" class="p-6 text-center text-gray-500">{{ t("scheduler.focus.noStaff") }}</p>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useScheduler } from "./context";
import { formatDate } from "../../utils/format";
import { hoursLabel } from "../../utils/calendarFocus";
import { toLocalDateStr } from "../../utils/staffAvailability";

const { t, locale, shownDays, weekRows, openDay, setFocus } = useScheduler();
const today = computed(() => toLocalDateStr(new Date()));
</script>
