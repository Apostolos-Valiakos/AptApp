<template>
  <!-- One staff member's appointments that their bonus counts (completed, or past and not cancelled or a no-show),
       by month, week or day. Read only: a click shows the booking's details. -->
  <Dialog
    v-model:visible="visible"
    modal
    :header="staff ? t('bonus.calendar.title', { name: staff.name }) : ''"
    :style="{ width: '64rem', maxWidth: '96vw' }"
    :contentStyle="{ paddingBottom: '1rem' }"
    data-testid="staff-calendar"
  >
    <p class="text-xs text-gray-500 mb-3">{{ t("bonus.calendar.note") }}</p>
    <div class="relative" :class="{ 'ph-fc': isPhone }">
      <div v-if="loading" class="absolute inset-x-0 top-0 h-0.5 bg-[var(--p-primary-color)] animate-pulse z-10" aria-hidden="true"></div>
      <FullCalendar v-if="visible && staff" ref="calendarRef" :options="options" />
    </div>

    <!-- The clicked booking, read only. -->
    <Dialog v-model:visible="detailsVisible" modal :header="selected?.client || ''" :style="{ width: '26rem', maxWidth: '92vw' }" data-testid="staff-calendar-details">
      <div v-if="selected" class="space-y-3 text-sm">
        <div class="flex items-center gap-2 text-gray-700">
          <i class="pi pi-calendar text-gray-400"></i>
          <span>{{ formatDate(selected.start, locale, "weekdayDayMonth") }} · {{ clockTime(selected.start) }}–{{ clockTime(selected.end) }}</span>
        </div>
        <div v-if="selected.phone" class="flex items-center gap-2 text-gray-700">
          <i class="pi pi-phone text-gray-400"></i><span>{{ selected.phone }}</span>
        </div>
        <div>
          <div class="text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">{{ t("bonus.calendar.services") }}</div>
          <div v-for="(s, i) in selected.services" :key="i" class="flex justify-between gap-3 py-1 border-b border-gray-100 last:border-0">
            <span class="text-gray-800">{{ s.name }} <span class="text-gray-400">· {{ s.minutes }}′</span></span>
            <span class="tabular-nums text-gray-700 whitespace-nowrap">{{ formatMoney(s.price) }}</span>
          </div>
        </div>
        <div class="flex justify-between gap-3 pt-1">
          <span class="text-gray-500">{{ t("bonus.calendar.total") }}</span>
          <span class="font-semibold tabular-nums">{{ formatMoney(selected.total) }}</span>
        </div>
        <div class="flex justify-between gap-3">
          <span class="text-gray-500">{{ t("bonus.calendar.paid") }}</span>
          <span class="tabular-nums">{{ formatMoney(selected.paid) }}</span>
        </div>
        <p v-if="selected.notes" class="text-xs text-gray-500 whitespace-pre-line border-t border-gray-100 pt-2">{{ selected.notes }}</p>
      </div>
    </Dialog>
  </Dialog>
</template>

<script setup lang="ts">
// Reads the shop's appointments for the dates shown (the calendar page's own
// request) and keeps this staff member's service lines on the bookings the
// bonus counts (as COUNTED in server/routes/bonus.js).
// What the cash / card filters hide stays hidden, as on every money screen.
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import Dialog from "primevue/dialog";
import FullCalendar from "@fullcalendar/vue3";
import dayGridPlugin from "@fullcalendar/daygrid";
import timeGridPlugin from "@fullcalendar/timegrid";
import elLocale from "@fullcalendar/core/locales/el";
import type { CalendarOptions, EventClickArg, EventInput, EventSourceFuncArg } from "@fullcalendar/core";
import { api } from "../../api/http";
import { usePhoneDesign } from "../../composables/usePhoneDesign";
import { useSettingsStore } from "../../stores/settings";
import { clockTime, formatDate, formatMoney } from "../../utils/format";
import { round2 } from "../../utils/money";
import { toLocalDateStr } from "../../utils/staffAvailability";
import { fullyHidden, hiddenAmount, shownMoney } from "../../utils/paymentFilters";

const props = defineProps<{ staff: { id: string; name: string } | null; initialDate?: Date | null }>();
const visible = defineModel<boolean>("visible", { default: false });

const { t, locale } = useI18n();
const settings = useSettingsStore();
const loading = ref(false);
const calendarRef = ref<any>(null);
// The phone design (not on a phone set to the classic look).
const isPhone = usePhoneDesign();

type Details = {
  client: string;
  phone: string | null;
  start: Date;
  end: Date;
  services: { name: string; minutes: number; price: number }[];
  total: number;
  paid: number;
  notes: string | null;
};
const selected = ref<Details | null>(null);
const detailsVisible = ref(false);

const filters = computed(() => ({ hideCashPaid: settings.hideCashPaid, hideCardPaid: settings.hideCardPaid }));

/** Completed, or past and neither cancelled nor a no-show. */
const counted = (a: any) => {
  const status = String(a.status || "").toLowerCase();
  if (status === "completed") return true;
  if (["cancelled", "no-show", "no_show"].includes(status)) return false;
  const first = (a.services || [])[0]?.start_time;
  return !!first && new Date(first).getTime() < Date.now();
};

/** This staff member's counted lines among `appointments`, one event per booking. */
const eventsFor = (appointments: any[]): EventInput[] =>
  appointments
    .filter((a) => counted(a) && !a.is_block)
    .flatMap((a) => {
      const lines = (a.services || []).filter(
        (s: any) => String(s.staff_id) === String(props.staff?.id) && !fullyHidden(s.charged, s.hidden, filters.value),
      );
      if (!lines.length) return [];
      const start = new Date(lines[0].start_time);
      const last = lines[lines.length - 1];
      const end = new Date(new Date(last.start_time).getTime() + Number(last.duration_minutes || 60) * 60000);
      const client = `${a.last_name || ""} ${a.first_name || ""}`.trim() || t("bonus.calendar.noClient");
      const money = shownMoney(a.total_cost, a.deposit_amount, a.services, filters.value);
      const details: Details = {
        client,
        phone: a.client_phone || null,
        start,
        end,
        services: lines.map((s: any) => ({
          name: s.variation_name ? `${s.service_name} (${s.variation_name})` : s.service_name,
          minutes: Number(s.duration_minutes || 0),
          price: Math.max(0, Number(s.charged || 0) - hiddenAmount(s.hidden, filters.value)),
        })),
        total: money.total,
        paid: money.paid,
        notes: a.internal_notes || null,
      };
      return [{
        id: String(a.id),
        // The service is what the bonus is about: it's all an event shows, in
        // every view. The client is in the details a click opens.
        title: details.services.map((x) => x.name).join(", "),
        start,
        end,
        backgroundColor: lines[0].service_color || lines[0].category_color || "var(--p-primary-color)",
        borderColor: "transparent",
        textColor: "#1f2937",
        extendedProps: { details },
      }];
    });

const loadEvents = async (info: EventSourceFuncArg, success: (events: EventInput[]) => void, failure: (err: Error) => void) => {
  loading.value = true;
  try {
    // The dates shown, asked for as the calendar page asks for them.
    const query = new URLSearchParams({ start: info.startStr, end: info.endStr });
    const rows = await api.get(`/api/v1/appointments?${query.toString()}`);
    success(eventsFor(Array.isArray(rows) ? rows : []));
  } catch (err: any) {
    failure(err);
  } finally {
    loading.value = false;
  }
};

// What each day shown earned (its hours bonus and that day's product
// commission), from the Bonus page's report for the dates shown; the title
// bar sums the days of the month, week or day in view. The monthly target and
// reviews aren't per day, so they're left out.
const dayBonus = ref<Record<string, number>>({});
const inView = ref<{ from: string; to: string } | null>(null);
const DAY = 86400000;
const loadBonus = async (start: Date, end: Date) => {
  const from = toLocalDateStr(start);
  const to = toLocalDateStr(new Date(end.getTime() - DAY));
  try {
    const report = await api.get(`/api/v1/reports/bonus?from=${from}&to=${to}`);
    const row = (report?.staff || []).find((s: any) => String(s.staff_id) === String(props.staff?.id));
    const byDay: Record<string, number> = {};
    for (const d of row?.days || []) byDay[d.date] = round2((byDay[d.date] || 0) + Number(d.bonus || 0));
    for (const p of row?.products || []) byDay[p.day] = round2((byDay[p.day] || 0) + Number(p.bonus || 0));
    dayBonus.value = byDay;
  } catch {
    dayBonus.value = {};
  }
};
const shownSum = computed(() => {
  const range = inView.value;
  if (!range) return 0;
  return round2(Object.entries(dayBonus.value).reduce((sum, [day, amount]) => (day >= range.from && day <= range.to ? sum + amount : sum), 0));
});
const amountHtml = (date: Date) => {
  const amount = dayBonus.value[toLocalDateStr(date)];
  return amount ? `<span class="bonus-day-amount" data-testid="bonus-day-amount">${formatMoney(amount)}</span>` : "";
};

const options = computed<CalendarOptions>(() => ({
  plugins: [dayGridPlugin, timeGridPlugin],
  initialView: "dayGridMonth",
  initialDate: props.initialDate || new Date(),
  locale: locale.value === "el" ? elLocale : "en-gb",
  firstDay: 1,
  // On a phone the title (with the sum) and ‹ Σήμερα › share a line and the
  // views go under them (assets/phone.css, .ph-fc); the computer's single
  // line doesn't fit.
  headerToolbar: isPhone.value
    ? { left: "title bonusSum", center: "prev,today,next", right: "dayGridMonth,timeGridWeek,timeGridDay" }
    : { left: "prev,next today", center: "title bonusSum", right: "dayGridMonth,timeGridWeek,timeGridDay" },
  customButtons: {
    // Not a button: the sum, drawn in the title bar (styled as text below).
    bonusSum: { text: t("bonus.calendar.sum", { amount: formatMoney(shownSum.value) }), click: () => {} },
  },
  datesSet: (arg: any) => {
    inView.value = { from: toLocalDateStr(arg.view.currentStart), to: toLocalDateStr(new Date(arg.view.currentEnd.getTime() - DAY)) };
    loadBonus(arg.start, arg.end);
  },
  // The day's amount: in month view beside the date, in week and day views
  // under the day's name.
  dayCellContent: (arg: any) =>
    arg.view.type === "dayGridMonth" ? { html: `${amountHtml(arg.date)}<span>${arg.dayNumberText}</span>` } : arg.dayNumberText,
  dayHeaderContent: (arg: any) =>
    arg.view.type === "dayGridMonth" ? arg.text : { html: `<span>${arg.text}</span>${amountHtml(arg.date)}` },
  height: "auto",
  slotMinTime: "07:00:00",
  slotMaxTime: "24:00:00",
  allDaySlot: false,
  dayMaxEventRows: 4,
  nowIndicator: true,
  editable: false,
  selectable: false,
  eventTimeFormat: { hour: "2-digit", minute: "2-digit", hour12: false },
  slotLabelFormat: { hour: "2-digit", minute: "2-digit", hour12: false },
  events: loadEvents,
  eventClick: (arg: EventClickArg) => {
    selected.value = arg.event.extendedProps.details as Details;
    detailsVisible.value = true;
  },
}));

// The cash / card filters changed while it's open: draw again with them.
watch(filters, () => calendarRef.value?.getApi?.().refetchEvents());
</script>

<style scoped>
/* The sum in the title bar reads as text, not a button. */
:deep(.fc .fc-bonusSum-button) {
  background: transparent;
  border: 0;
  box-shadow: none;
  color: var(--p-primary-700, #374151);
  font-weight: 700;
  cursor: default;
  pointer-events: none;
}
:deep(.bonus-day-amount) {
  padding: 0 4px;
  border-radius: 6px;
  background: var(--p-primary-50, #f3f4f6);
  color: var(--p-primary-700, #374151);
  font-size: 11px;
  font-weight: 700;
}
/* Month view: the amount on the left of the cell's top line, the date on the
   right; on a phone's narrow cells, the amount under the date. */
:deep(.fc-daygrid-day-number) {
  display: flex;
  flex: 1;
  justify-content: space-between;
  align-items: center;
  gap: 4px;
}
@media (max-width: 767px) {
  :deep(.fc-daygrid-day-number) {
    flex-direction: column-reverse;
    align-items: flex-end;
    gap: 1px;
  }
  :deep(.bonus-day-amount) {
    padding: 0 2px;
    font-size: 9px;
    white-space: nowrap;
  }
}
:deep(.fc-col-header-cell-cushion) {
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
}
</style>
