<template>
  <!-- Phones (design B, docs/mobile/MOBILE_PLAN.md step 5): a booking tapped
       on the calendar, in a sheet from the bottom. The time, the services,
       who, where, the notes and, for the front desk, the client's phone and
       the money (as the cash / card filters show it). Αλλαγή and Πληρωμή open
       the booking dialog; a therapist only looks. -->
  <Drawer
    :visible="!!event"
    position="bottom"
    class="ph-drawer ph-sheet !h-auto"
    :showCloseIcon="false"
    :blockScroll="true"
    @update:visible="(v: boolean) => !v && emit('close')"
  >
    <template #container>
      <div v-if="appt" class="ph-bs" data-testid="booking-sheet">
        <div class="ph-bs-handle"></div>
        <div class="flex items-start justify-between gap-3">
          <div class="min-w-0">
            <div class="ph-label">{{ when }}</div>
            <h2 class="ph-serif ph-bs-title" data-testid="booking-sheet-title">{{ title }}</h2>
          </div>
          <button type="button" class="ph-bs-close" :aria-label="t('common.close')" data-testid="booking-sheet-close" @click="emit('close')">
            <i class="pi pi-times"></i>
          </button>
        </div>

        <button type="button" class="ph-bs-client" :disabled="isStaff || !appt.client_id" data-testid="booking-sheet-client" @click="emit('client', appt)">
          <span class="ph-bs-avatar">{{ initials }}</span>
          <span class="min-w-0 flex-1 text-left">
            <b class="block truncate">{{ clientName }}</b>
            <span v-if="!isStaff && appt.client_phone" class="ph-bs-sub" data-testid="booking-sheet-phone">{{ appt.client_phone }}</span>
          </span>
          <a
            v-if="!isStaff && appt.client_phone"
            :href="`tel:${appt.client_phone}`"
            class="ph-bs-call"
            :aria-label="t('scheduler.phone.call')"
            data-testid="booking-sheet-call"
            @click.stop
          ><i class="pi pi-phone"></i></a>
        </button>

        <ul class="ph-bs-lines">
          <li v-for="(s, i) in appt.services" :key="i" data-testid="booking-sheet-line">
            <div class="flex justify-between gap-3">
              <b class="min-w-0">{{ s.service_name }}</b>
              <span class="ph-bs-sub whitespace-nowrap">{{ clockTime(s.start_time) }} · {{ s.duration_minutes }}′</span>
            </div>
            <div v-if="s.variation_name" class="ph-bs-variation">{{ s.variation_name }}</div>
            <div class="ph-bs-sub">
              {{ s.staff_name }}<template v-if="s.room_name"> · <i class="pi pi-home text-[10px]"></i> {{ s.room_name }}</template>
            </div>
          </li>
        </ul>

        <dl v-if="!isStaff" class="ph-bs-money" data-testid="booking-sheet-money">
          <div><dt>{{ t("scheduler.phone.price") }}</dt><dd>{{ formatMoney(money.total) }}</dd></div>
          <div><dt>{{ t("common.paid") }}</dt><dd>{{ formatMoney(money.paid) }}</dd></div>
        </dl>

        <p v-if="appt.booking_notes" class="ph-bs-note" data-testid="booking-sheet-notes">{{ appt.booking_notes }}</p>
        <p v-if="appt.payment_status === 'paid'" class="ph-bs-lock" data-testid="booking-sheet-locked">
          <i class="pi pi-lock text-[11px]"></i>{{ t("scheduler.phone.paidLocked") }}
        </p>

        <div v-if="isStaff" class="ph-bs-actions">
          <button type="button" class="ph-btn ph-btn-ghost flex-1" data-testid="booking-sheet-details" @click="emit('edit', appt)">
            <i class="pi pi-eye"></i>{{ t("scheduler.phone.details") }}
          </button>
        </div>
        <div v-else class="ph-bs-actions">
          <button type="button" class="ph-btn ph-btn-ghost flex-1" data-testid="booking-sheet-edit" @click="emit('edit', appt)">{{ t("scheduler.phone.edit") }}</button>
          <button v-if="appt.payment_status !== 'paid'" type="button" class="ph-btn flex-1" data-testid="booking-sheet-pay" @click="emit('pay', appt)">
            <i class="pi pi-wallet"></i>{{ t("scheduler.phone.pay") }}
          </button>
        </div>
      </div>
    </template>
  </Drawer>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import Drawer from "primevue/drawer";
import { useAuthStore } from "../../stores/auth";
import { clockTime, formatMoney } from "../../utils/format";

// `event`: the calendar card tapped (its fullAppointment and the money the
// cash / card filters leave shown); null when closed.
const props = defineProps<{ event: any | null }>();
const emit = defineEmits<{ close: []; edit: [appt: any]; pay: [appt: any]; client: [appt: any] }>();
const { t, locale } = useI18n();
const authStore = useAuthStore();
const isStaff = computed(() => authStore.isStaff);

const appt = computed(() => props.event?.extendedProps?.fullAppointment || null);
const title = computed(() => props.event?.extendedProps?.service_name || appt.value?.services?.[0]?.service_name || "");
const clientName = computed(() => `${appt.value?.last_name || ""} ${appt.value?.first_name || ""}`.trim());
const initials = computed(() =>
  [appt.value?.last_name, appt.value?.first_name].filter(Boolean).map((w: string) => w[0]).join("").toLocaleUpperCase("el").slice(0, 2) || "·",
);
// The booking's whole span: «12:00 – 13:00 · Σάββατο 28/11».
const when = computed(() => {
  const lines = appt.value?.services || [];
  if (!lines.length) return "";
  const starts = lines.map((s: any) => new Date(s.start_time).getTime());
  const ends = lines.map((s: any) => new Date(s.start_time).getTime() + (s.duration_minutes || 60) * 60000);
  const from = new Date(Math.min(...starts));
  const day = from.toLocaleDateString(locale.value === "el" ? "el-GR" : "en-GB", { weekday: "long", day: "numeric", month: "numeric" });
  return `${clockTime(from)} – ${clockTime(Math.max(...ends))} · ${day}`;
});
// What the cash / card filters leave shown (the calendar worked it out).
const money = computed(() => {
  const shown = props.event?.extendedProps?.shownMoney;
  return {
    total: Number(shown?.current_appt_total ?? appt.value?.current_appt_total ?? 0),
    paid: Number(shown?.deposit_amount ?? appt.value?.deposit_amount ?? 0),
  };
});
</script>

<style scoped>
.ph-bs {
  background: var(--ph-card);
  color: var(--ph-ink);
  border-radius: 28px 28px 0 0;
  padding: 10px 20px calc(var(--ph-safe-bottom) + 22px);
  max-height: 88dvh;
  overflow-y: auto;
}
.ph-bs-handle {
  width: 38px;
  height: 4px;
  border-radius: 4px;
  background: #e4d8ca;
  margin: 0 auto 14px;
}
.ph-bs-title {
  font-size: 26px;
  line-height: 1.15;
  margin: 4px 0 0;
}
.ph-bs-close {
  width: 40px;
  height: 40px;
  flex: none;
  border-radius: 50%;
  background: var(--ph-cream);
  border: 1px solid var(--ph-line);
  display: grid;
  place-items: center;
}
.ph-bs-client {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 12px;
  margin-top: 12px;
  padding: 10px 0;
  border-bottom: 1px solid var(--ph-line);
}
.ph-bs-client:disabled {
  opacity: 1;
}
.ph-bs-avatar {
  width: 40px;
  height: 40px;
  flex: none;
  border-radius: 50%;
  background: var(--ph-ink);
  color: var(--ph-cream);
  display: grid;
  place-items: center;
  font-size: 13px;
  font-weight: 700;
}
.ph-bs-call {
  width: 44px;
  height: 44px;
  flex: none;
  border-radius: 14px;
  background: var(--ph-cream);
  display: grid;
  place-items: center;
  color: var(--ph-ink);
}
.ph-bs-sub {
  font-size: 12.5px;
  color: var(--ph-muted);
}
.ph-bs-variation {
  font-size: 12.5px;
  font-weight: 600;
  color: #8b6f4e;
}
.ph-bs-lines li {
  padding: 11px 0;
  border-bottom: 1px solid var(--ph-line);
  font-size: 14px;
}
.ph-bs-money {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  margin: 12px 0 0;
}
.ph-bs-money div {
  background: var(--ph-cream);
  border-radius: 14px;
  padding: 9px 12px;
}
.ph-bs-money dt {
  font-size: 11.5px;
  color: var(--ph-muted);
}
.ph-bs-money dd {
  margin: 0;
  font-size: 16px;
  font-weight: 600;
}
.ph-bs-note {
  margin: 12px 0 0;
  background: var(--ph-cream);
  border-radius: 14px;
  padding: 10px 12px;
  font-size: 13px;
  color: #5b4a3e;
  white-space: pre-line;
}
.ph-bs-lock {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 12px 0 0;
  background: var(--ph-ok-bg);
  color: var(--ph-ok);
  border-radius: 14px;
  padding: 9px 12px;
  font-size: 12.5px;
  font-weight: 600;
}
.ph-bs-actions {
  display: flex;
  gap: 10px;
  margin-top: 16px;
}
</style>
