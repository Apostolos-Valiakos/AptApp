<template>
  <!-- Phones (design B): one day's bookings as a list. Chips choose whose
       (everyone, or one therapist: then their summary and their free gaps,
       which the front desk can tap to book). Rows come from utils/agenda.ts. -->
  <div class="ph-ag" data-testid="phone-agenda">
    <div class="ph-hscroll pb-1" role="group" :aria-label="t('scheduler.phone.whose')">
      <button type="button" class="ph-chip" :aria-pressed="staffChip === 'all'" data-testid="agenda-chip-all" @click="staffChip = 'all'">
        {{ t("scheduler.phone.everyone") }}
      </button>
      <button
        v-for="s in staffChips"
        :key="s.id"
        type="button"
        class="ph-chip"
        :aria-pressed="staffChip === s.id"
        :data-testid="`agenda-chip-${s.id}`"
        @click="staffChip = s.id"
      >
        {{ s.own ? t("scheduler.phone.me") : s.name }}
      </button>
    </div>

    <div v-if="agendaSummary" class="ph-ag-sum" data-testid="agenda-summary">
      <div><b>{{ agendaSummary.bookings }}</b><span>{{ t("scheduler.phone.bookings", agendaSummary.bookings) }}</span></div>
      <div><b>{{ shortDuration(agendaSummary.minutes) }}</b><span>{{ t("scheduler.phone.booked") }}</span></div>
      <div v-if="agendaSummary.hours"><b>{{ agendaSummary.hours }}</b><span>{{ t("scheduler.phone.hours") }}</span></div>
    </div>

    <p v-if="!agendaRows.some((r) => r.kind === 'card')" class="ph-ag-empty" data-testid="agenda-empty">{{ t("scheduler.phone.empty") }}</p>

    <div class="ph-ag-rows">
      <template v-for="(row, i) in agendaRows" :key="row.kind + i">
        <div v-if="row.kind === 'now'" class="ph-ag-now" data-testid="agenda-now">
          <span>{{ clockTime(row.start) }}</span><i></i>
        </div>

        <div v-else-if="row.kind === 'gap'" class="ph-ag-row">
          <div class="ph-ag-time"></div>
          <button type="button" class="ph-ag-gap" :disabled="isStaffRole" data-testid="agenda-gap" @click="openGap(row.start, row.end)">
            <span>{{ t("scheduler.phone.free", { time: shortDuration(row.minutes) }) }}</span>
            <span>{{ clockTime(row.start) }} – {{ clockTime(row.end) }}<i v-if="!isStaffRole" class="pi pi-plus ml-2 text-[10px]"></i></span>
          </button>
        </div>

        <div v-else-if="row.kind === 'break'" class="ph-ag-row">
          <div class="ph-ag-time">{{ clockTime(row.start) }}</div>
          <button type="button" class="ph-ag-break" data-testid="agenda-break" @click="openCard(row.item.event)">
            {{ row.item.event.title }}
          </button>
        </div>

        <div v-else class="ph-ag-row" :class="{ 'ph-ag-past': isPast(row) }">
          <div class="ph-ag-time">{{ clockTime(row.start) }}<small>{{ minutesOf(row) }}′</small></div>
          <button
            type="button"
            class="ph-ag-card ph-card"
            :class="cardClass(row.item.event)"
            :style="{ '--c': row.item.event.backgroundColor }"
            data-testid="agenda-card"
            @click="openCard(row.item.event)"
          >
            <span class="ph-ag-svc">{{ row.item.event.extendedProps.service_name }}<template v-if="!shownStaffId && row.item.event.extendedProps.staff_name"> · {{ firstName(row.item.event.extendedProps.staff_name) }}</template></span>
            <span class="ph-ag-who">
              {{ row.item.event.extendedProps.client_name }}<template v-if="row.item.event.extendedProps.room_name"> · <i class="pi pi-home text-[10px]"></i> {{ row.item.event.extendedProps.room_name }}</template>
            </span>
            <span v-if="pillOf(row.item.event)" class="ph-pill mt-1.5" :class="pillOf(row.item.event)!.tone" data-testid="agenda-pill">
              <i v-if="pillOf(row.item.event)!.lock" class="pi pi-lock text-[9px]"></i>{{ pillOf(row.item.event)!.text }}
            </span>
          </button>
        </div>
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
import { clockTime } from "../../utils/format";
import { statusKey } from "../../utils/appointmentStatus";
import { useScheduler } from "./context";

const { t, isStaffRole, staffChip, staffChips, shownStaffId, agendaRows, agendaSummary, openCard, openGap } = useScheduler();

// «45′», «1ω», «1ω 30′»: short enough for a chip or a summary tile.
const shortDuration = (minutes: number) => {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return t("scheduler.phone.durM", { m });
  return m ? t("scheduler.phone.durHM", { h, m }) : t("scheduler.phone.durH", { h });
};
const minutesOf = (row: { start: Date; end: Date }) => Math.round((row.end.getTime() - row.start.getTime()) / 60000);
const isPast = (row: { end: Date }) => row.end.getTime() < Date.now();
const firstName = (name: string) => String(name).split(" ")[0];

// The state that matters on a card: paid (locked), owed after the visit, or
// where the booking is (arrived, started…). Staff see no amounts anywhere.
const pillOf = (event: any): { text: string; tone: string; lock?: boolean } | null => {
  const appt = event.extendedProps.fullAppointment || {};
  if (event.extendedProps.offlineState) return { text: t("scheduler.phone.waitingSync"), tone: "ph-pill-warn" };
  if (appt.payment_status === "paid") return { text: t("scheduler.phone.paid"), tone: "ph-pill-ok", lock: true };
  if (appt.status === "completed" && Number(appt.deposit_amount || 0) < Number(appt.current_appt_total || 0) - 0.01) {
    return { text: t("scheduler.phone.unpaid"), tone: "ph-pill-bad" };
  }
  if (!appt.status || appt.status === "new") return null;
  const tone = appt.status === "arrived" || appt.status === "started" ? "ph-pill-warn" : appt.status === "cancelled" || appt.status === "no-show" ? "ph-pill-bad" : "ph-pill-mute";
  return { text: t(`common.status.${statusKey(appt.status)}`), tone };
};
const cardClass = (event: any) => ({
  "ph-ag-void": ["cancelled", "no-show"].includes(event.extendedProps.fullAppointment?.status),
  "ph-ag-offline": !!event.extendedProps.offlineState,
});
</script>

<style scoped>
.ph-ag {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
/* The list scrolls (it's the page's flex child): its parts keep their height
   instead of shrinking to fit. */
.ph-ag > * {
  flex-shrink: 0;
}
.ph-ag-sum {
  display: flex;
  gap: 8px;
}
.ph-ag-sum > div {
  flex: 1;
  background: var(--ph-card);
  border: 1px solid var(--ph-line);
  border-radius: 16px;
  padding: 9px 12px;
}
.ph-ag-sum b {
  display: block;
  font-size: 17px;
  font-weight: 600;
}
.ph-ag-sum span {
  font-size: 11.5px;
  color: var(--ph-muted);
}
.ph-ag-empty {
  text-align: center;
  color: var(--ph-muted);
  padding: 24px 0;
  font-size: 14px;
}
.ph-ag-rows {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.ph-ag-row {
  display: flex;
  gap: 10px;
}
.ph-ag-time {
  width: 46px;
  flex: none;
  padding-top: 12px;
  text-align: right;
  font-size: 13px;
  font-weight: 600;
}
.ph-ag-time small {
  display: block;
  margin-top: 2px;
  font-size: 11px;
  font-weight: 400;
  color: var(--ph-muted);
}
.ph-ag-card {
  position: relative;
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  padding: 11px 13px 11px 16px;
  text-align: left;
  overflow: hidden;
}
.ph-ag-card::before {
  content: "";
  position: absolute;
  left: 0;
  top: 10px;
  bottom: 10px;
  width: 4px;
  border-radius: 0 4px 4px 0;
  background: var(--c, var(--ph-accent));
}
.ph-ag-svc {
  font-size: 14.5px;
  font-weight: 600;
}
.ph-ag-who {
  font-size: 12.5px;
  color: var(--ph-muted);
}
.ph-ag-past {
  opacity: 0.6;
}
.ph-ag-void .ph-ag-svc {
  text-decoration: line-through;
}
.ph-ag-offline {
  border-style: dashed;
  border-color: var(--ph-warn);
}
.ph-ag-gap,
.ph-ag-break {
  flex: 1;
  min-height: 44px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 0 13px;
  border-radius: 16px;
  font-size: 12.5px;
  color: var(--ph-muted);
}
.ph-ag-gap {
  border: 1.5px dashed #ddcfbf;
}
.ph-ag-gap:disabled {
  opacity: 1;
}
.ph-ag-break {
  background: repeating-linear-gradient(135deg, rgba(143, 116, 98, 0.1) 0 6px, transparent 6px 12px);
  border: 1px solid var(--ph-line);
}
.ph-ag-now {
  display: flex;
  align-items: center;
  gap: 8px;
}
.ph-ag-now span {
  width: 46px;
  text-align: right;
  font-size: 11px;
  font-weight: 700;
  color: var(--ph-bad);
}
.ph-ag-now i {
  position: relative;
  flex: 1;
  height: 2px;
  background: var(--ph-bad);
}
.ph-ag-now i::before {
  content: "";
  position: absolute;
  left: -4px;
  top: -3px;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--ph-bad);
}
</style>
