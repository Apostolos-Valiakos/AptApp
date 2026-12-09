<template>
  <div class="space-y-4" data-w="svc-root">
    <div class="flex justify-between items-end">
      <label
        class="text-xs font-bold text-slate-400 uppercase tracking-widest flex items-center gap-2"
      >
        <i class="pi pi-list text-[var(--p-primary-400)]"></i>
        {{ t("bookingServices.label") }}
      </label>
      <span
        class="text-[11px] rounded-full px-2.5 py-0.5 font-bold"
        style="background-color: var(--p-primary-color); color: white"
      >
        {{
          shownCount === 1
            ? t("bookingServices.countSingle", { n: shownCount })
            : t("bookingServices.countPlural", { n: shownCount })
        }}
      </span>
    </div>

    <!-- Drag a row by its handle to change the order; a combo service moves
         with the rows it generated. Times then follow each other again. -->
    <draggable
      :model-value="rowGroups"
      item-key="key"
      handle=".service-drag-handle"
      ghost-class="drag-ghost"
      :animation="150"
      :force-fallback="true"
      class="space-y-4"
      data-w="svc-list"
      @update:model-value="onReorder"
    >
      <template #item="{ element: rowGroup }">
      <div class="space-y-4" data-w="svc-list" :data-testid="'service-group'">
    <div
      v-for="service in rowGroup.rows"
      v-show="!isHidden(service)"
      :key="keyFor(service)"
      data-w="svc-card"
      class="relative px-4 pb-4 pt-7 md:p-6 bg-white border border-transparent rounded-2xl shadow-[0_8px_30px_rgb(0,0,0,0.04)] hover:shadow-[0_8px_30px_rgb(255,147,212,0.12)] hover:border-[var(--p-primary-200)] transition-all duration-300 group"
      :data-testid="'service-row'"
    >
      <i
        v-if="rowGroups.length > 1 && service === rowGroup.rows[0]"
        class="pi pi-bars service-drag-handle absolute left-2 top-2 cursor-grab active:cursor-grabbing text-gray-300 hover:text-gray-500 text-sm"
        :title="t('bookingServices.dragToReorder')"
        data-testid="service-drag-handle"
      ></i>
      <div
        class="absolute left-0 top-6 bottom-6 w-1 bg-[var(--p-primary-300)] rounded-r-full opacity-0 group-hover:opacity-100 transition-opacity"
      ></div>
      <button
        v-if="!locked && modelValue.length > 1"
        @click="removeService(modelValue.indexOf(service))"
        class="absolute -right-2 -top-2 bg-white p-1 rounded-full shadow border border-gray-200 text-gray-400 hover:text-red-600 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity z-10"
      >
        <i class="pi pi-trash text-xs"></i>
      </button>

      <!-- A locked (paid) booking keeps each row's service and price; its
           staff, date, time, duration, room and note still change. -->
      <div class="flex flex-col sm:flex-row gap-4 mb-5" data-w="svc-top">
        <div class="flex-grow" :inert="locked || undefined" :class="{ 'opacity-60': locked }" data-testid="service-locked-part">
          <label class="text-xs text-gray-500 block mb-1">{{
            t("bookingServices.service")
          }}</label>
          <button
            type="button"
            class="h-[54px] w-full flex items-center justify-between gap-2 px-3 text-sm border border-gray-300 rounded-md bg-white hover:border-gray-400 transition-colors"
            data-testid="service-picker"
            @click="openPicker(modelValue.indexOf(service))"
          >
            <span class="flex items-center gap-2 min-w-0">
              <span :class="displayName(service) ? 'text-gray-900' : 'text-gray-400'" class="truncate">
                {{ displayName(service) || t('bookingServices.selectService') }}
              </span>
              <i
                v-if="service.service_archived"
                class="pi pi-box text-gray-400 text-xs flex-shrink-0"
                :title="t('services.archivedTooltip')"
              ></i>
            </span>
            <i class="pi pi-chevron-down text-gray-400 text-xs"></i>
          </button>
          <div v-if="otherVariations(service).length" class="flex gap-1.5 mt-2 overflow-x-auto pb-1 -mx-1 px-1 md:flex-wrap md:overflow-visible md:pb-0 md:mx-0 md:px-0">
            <button
              v-for="v in otherVariations(service)"
              :key="v.id"
              type="button"
              class="inline-flex flex-shrink-0 whitespace-nowrap items-center gap-1 px-2.5 py-1.5 md:py-1 rounded-full text-xs font-medium border border-[var(--p-primary-200)] text-[var(--p-primary-700)] bg-[var(--p-primary-50)] hover:bg-[var(--p-primary-100)] transition-colors"
              :title="t('bookingServices.addVariationAfter')"
              @click="addVariationAfter(modelValue.indexOf(service), v)"
            >
              <i class="pi pi-plus text-[10px]"></i>
              {{ v.name }} · {{ v.duration_minutes }}′ · {{ formatMoney(v.price, { compact: true }) }}
            </button>
          </div>
        </div>

        <div class="w-full sm:w-1/3">
          <label class="text-xs text-gray-500 block mb-1">
            {{ t("bookingServices.staff") }}
            <span v-if="requireStaff" class="text-red-500">*</span>
          </label>
          <Dropdown
            v-model="service.staff_id"
            data-testid="service-staff"
            @update:modelValue="onStaffChanged(service)"
            :options="getFilteredStaff(service)"
            optionLabel="label"
            optionValue="id"
            class="w-full p-inputtext-sm"
            :class="{ 'p-invalid': isStaffMissing(service) }"
            :placeholder="requireStaff ? t('bookingServices.selectStaff') : t('bookingServices.anyStaff')"
          />
          <p v-if="isStaffMissing(service)" class="text-xs text-red-500 mt-1">
            {{ t("bookingServices.staffRequired") }}
          </p>
          <p v-else-if="overtimeNote(service)" class="text-xs text-amber-700 mt-1">
            <i class="pi pi-clock text-[10px] mr-0.5"></i>{{ overtimeNote(service) }}
          </p>
        </div>
      </div>

      <div class="grid grid-cols-2 sm:grid-cols-4 gap-4" data-w="svc-grid">
        <div class="col-span-2 min-w-0">
          <div class="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-2">
            <div class="min-w-0">
              <label class="text-xs text-gray-500 block mb-1">{{
                t("bookingServices.date")
              }}</label>
              <Calendar
                :modelValue="service.start_time"
                dateFormat="dd/mm/yy"
                class="w-full min-w-0"
                inputClass="w-full h-[54px] text-sm"
                @update:modelValue="(d: Date) => onDateChange(service, d)"
              />
            </div>
            <div class="min-w-0">
              <label class="text-xs text-gray-500 block mb-1">{{
                t("bookingServices.startTime")
              }}</label>
              <TimeDropdown
                :modelValue="formatTime(service.start_time)"
                :minTime="shopMinTime"
                :maxTime="shopMaxTime"
                @update:modelValue="(t: string) => onTimeChange(service, t)"
              />
            </div>
          </div>
        </div>

        <div class="col-span-1 min-w-0">
          <label class="text-xs text-gray-500 block mb-1">{{
            t("bookingServices.duration")
          }}</label>
          <!-- On the gift-card staff member a line always lasts 10 minutes. -->
          <InputNumber
            v-model="service.duration_override"
            suffix=" min"
            class="w-full"
            inputClass="w-full h-[54px] text-sm"
            :disabled="onGiftCard(service)"
            :title="onGiftCard(service) ? t('bookingServices.giftCardMinutes', { n: GIFT_CARD_MINUTES }) : undefined"
            data-testid="service-duration"
            @update:modelValue="() => recalcTimes()"
          />
        </div>
        <div class="col-span-1 min-w-0" v-if="isShopAdmin" :inert="locked || undefined" :class="{ 'opacity-60': locked }" data-testid="service-price">
          <label class="text-xs text-gray-500 block mb-1">{{
            t("bookingServices.price")
          }}</label>
          <!-- Part of it hidden by the cash/card filters: shows what's left,
               locked, so the real price is never saved changed. -->
          <InputNumber
            v-if="hiddenPart(service) > 0"
            :modelValue="Math.max(0, Number(service._charged ?? service.price_override ?? 0) - hiddenPart(service))"
            mode="currency"
            currency="EUR"
            disabled
            class="w-full"
            inputClass="w-full h-[54px] text-sm"
          />
          <InputNumber
            v-else
            v-model="service.price_override"
            mode="currency"
            currency="EUR"
            class="w-full"
            inputClass="w-full h-[54px] text-sm"
          />
        </div>
      </div>

      <!-- The line's room (docs/rooms/ROOMS_PLAN.md): any active room, the
           first one filled in for a new line. A room is always available
           while it's active: nothing counts who's in it. Not for the sauna
           and hammam, still staff members with their own places. -->
      <div v-if="roomOptionsFor(service)" class="flex flex-col sm:flex-row sm:items-center gap-2 mt-4 mb-1" data-w="svc-room" data-testid="service-room">
        <label class="text-xs text-gray-500 sm:w-20 flex-shrink-0" :for="`service-room-${modelValue.indexOf(service)}`">{{ t("bookingServices.room") }}</label>
        <Dropdown
          :inputId="`service-room-${modelValue.indexOf(service)}`"
          :modelValue="service.room_id ?? null"
          :options="roomOptionsFor(service)!"
          optionLabel="label"
          optionValue="value"
          :placeholder="t('bookingServices.noRoom')"
          class="w-full sm:w-72"
          data-testid="service-room-select"
          @update:modelValue="(v: string | null) => (service.room_id = v)"
        />
      </div>

      <!-- This service's own note, for its staff member (the shop only; the
           booking's notes are for the whole visit). -->
      <div class="mt-4" data-w="svc-note">
        <label class="text-xs text-gray-500 block mb-1" :for="`service-notes-${modelValue.indexOf(service)}`">{{ t("bookingServices.notes") }}</label>
        <Textarea
          :id="`service-notes-${modelValue.indexOf(service)}`"
          v-model="service.notes"
          rows="2"
          autoResize
          maxlength="2000"
          class="w-full text-sm"
          :placeholder="t('bookingServices.notesPlaceholder')"
          data-testid="service-notes"
        />
      </div>
    </div>
      </div>
      </template>
    </draggable>

    <button
      v-if="!locked"
      @click="addService"
      data-w="svc-add"
      class="group w-full py-3.5 border-2 border-dashed border-gray-200 rounded-2xl flex items-center justify-center gap-2 text-gray-400 font-semibold hover:border-[var(--p-primary-300)] hover:text-[var(--p-primary-600)] hover:bg-[var(--p-primary-50)] transition-all duration-200"
    >
      <i
        class="pi pi-plus-circle text-lg transition-transform group-hover:rotate-90 duration-200"
      ></i>
      <span>{{ t("bookingServices.addService") }}</span>
    </button>

    <ServicePickerDialog
      v-model:visible="pickerVisible"
      :services="services"
      :staff="staff"
      :currentStaffId="pickerIndex !== null ? modelValue[pickerIndex]?.staff_id : null"
      :currentServiceId="pickerIndex !== null ? modelValue[pickerIndex]?.service_id : null"
      :currentVariationName="pickerIndex !== null ? modelValue[pickerIndex]?.variation_name : null"
      @picked="onServicePicked"
    />
  </div>
</template>

<script setup lang="ts">
import { clockTime } from "../../utils/format";
import { formatMoney } from "../../utils/format";
import { ref, computed, watch, onMounted, type PropType } from "vue";
import { useI18n } from "vue-i18n";
import { useAuthStore } from "../../stores/auth";
import { isStaffAvailable, describeWorkingDay } from "../../utils/staffAvailability";
import { api } from "../../api/http";
import { useCalendarStore } from "../../stores/calendar";
import { displayServiceName } from "../../utils/serviceVariations";
import ServicePickerDialog, { type PickedService } from "./ServicePickerDialog.vue";
import draggable from "vuedraggable";
import TimeDropdown from "./TimeDropdown.vue";
import { pinStartTimes } from "../../utils/serviceSequence";
import { splitCombo } from "../../utils/comboSplit";
import { placeStaffFor } from "../../utils/placeStaff";
import { GIFT_CARD_MINUTES, isGiftCardStaff } from "../../utils/giftCardStaff";
const { t } = useI18n();
const authStore = useAuthStore();
const isShopAdmin = authStore.isShopAdmin;

const props = defineProps({
  modelValue: { type: Array as () => any[], required: true },
  // Rows hidden by the cash/card filters: kept in the booking, not shown.
  isHidden: { type: Function as unknown as () => (row: any) => boolean, default: () => false },
  // How much of a row's price the cash/card filters hide (0 when none).
  hiddenPart: { type: Function as unknown as () => (row: any) => number, default: () => 0 },
  services: { type: Array as () => any[], default: () => [] },
  staff: { type: Array as () => any[], default: () => [] },
  baseStartTime: { type: Date, default: () => new Date() },
  defaultStaffId: { type: [Number, String] as PropType<number | string | null>, default: null },
  timeOff: { type: Array as () => any[], default: () => [] },
  workingHours: { type: Array as () => any[], default: () => [] },
  requireStaff: { type: Boolean, default: true },
  shopMinTime: { type: String, default: "00:00" },
  shopMaxTime: { type: String, default: "23:45" },
  // A booking paid in full: its services and their prices stay as paid (no
  // rows added or removed); who, when, how long and where still change.
  locked: { type: Boolean, default: false },
});

const emit = defineEmits(["update:modelValue"]);

// --- Rooms (docs/rooms/ROOMS_PLAN.md) ---
// The shop's rooms, read afresh when the dialog opens and kept in the calendar
// store, where the calendar's Rooms view and the change summary read them too.
// A room is always available while it's active (an admin turns one off in
// Settings); nothing counts who's in it.
type Room = { id: string; name: string; capacity: number; sort_order: number; is_active: boolean };
const calendarStore = useCalendarStore();
const rooms = computed<Room[]>(() => (Array.isArray(calendarStore.rooms) ? calendarStore.rooms : []));
onMounted(async () => {
  try {
    calendarStore.rooms = await api.get("/api/v1/rooms");
  } catch {
    // Offline or refused: the rooms the calendar loaded (or none).
  }
});
const activeRooms = computed(() =>
  rooms.value.filter((r) => r.is_active).sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name)),
);
// The sauna and hammam are still staff members with places of their own.
const isPlaceRow = (row: any) => Number(props.staff.find((s: any) => String(s.id) === String(row.staff_id))?.capacity) > 1;
// No room for those, for a time block's row (no service), or when the shop has none.
const takesRoom = (row: any) => !!row.service_id && !isPlaceRow(row) && activeRooms.value.length > 0;

// "No room", then the active rooms with how many people each takes (for
// information); an inactive room a line already has stays in its list.
const roomOptionsFor = (row: any) => {
  if (!takesRoom(row)) return null;
  const current = rooms.value.find((r) => !r.is_active && String(r.id) === String(row.room_id));
  return [
    { value: null, label: t("bookingServices.noRoom") },
    ...[...activeRooms.value, ...(current ? [current] : [])].map((r) => ({
      value: r.id,
      label: `${r.name} · ${t("bookingServices.roomPeople", { n: r.capacity }, r.capacity)}`,
    })),
  ];
};

// A new line (no room_id at all yet) gets the first active room; a line
// loaded from a booking keeps what it has, none included. A sauna / hammam
// line never has one.
watch(
  () => [props.modelValue.map((r: any) => `${r.service_id}|${r.staff_id}|${r.room_id === undefined}`), activeRooms.value.length],
  () => {
    if (props.locked) return;
    for (const row of props.modelValue) {
      if (isPlaceRow(row)) {
        if (row.room_id) row.room_id = null;
        continue;
      }
      if (row.room_id === undefined && takesRoom(row)) row.room_id = activeRooms.value[0].id;
    }
  },
  { immediate: true },
);

// null = available; otherwise why not ("time_off" or "outside_hours").
const staffUnavailableReason = (staffId: any, serviceStart: any, durationMinutes: number) => {
  if (!serviceStart) return null;
  const start = new Date(serviceStart);
  const end = new Date(start.getTime() + (durationMinutes || 60) * 60000);
  const result = isStaffAvailable({
    staffList: props.staff,
    workingHours: props.workingHours,
    timeOff: props.timeOff,
    staffId,
    start,
    end,
  });
  return result.available ? null : result.reason || "time_off";
};

// Admin, super admin and frontdesk may book staff outside their working
// hours (overtime) after confirming on save; leave and breaks stay blocked.
const canBookOvertime = computed(() => authStore.isShopAdmin);

const overtimeNote = (service: any) => {
  if (!service.staff_id || !service.start_time) return "";
  if (staffUnavailableReason(service.staff_id, service.start_time, service.duration_override) !== "outside_hours") return "";
  const hours = describeWorkingDay(props.workingHours, props.staff, service.staff_id, new Date(service.start_time));
  return hours
    ? t("bookingServices.overtimeNote", { hours })
    : t("bookingServices.overtimeNoteDayOff");
};


const isStaffMissing = (service: any) =>
  props.requireStaff && !!service.service_id && !service.staff_id;

// Date and time are edited as two separate widgets (a plain date picker +
// the 5-min TimeDropdown) but both write back into the same underlying
// start_time Date — everything else (recalcTimes, combo splitting, save)
// keeps working off that single field unchanged.
const formatTime = clockTime;

const onDateChange = (service: any, newDate: Date) => {
  const merged = new Date(service.start_time);
  merged.setFullYear(newDate.getFullYear(), newDate.getMonth(), newDate.getDate());
  service.start_time = merged;
  pinStartTimes(props.modelValue, props.modelValue.indexOf(service));
  recalcTimes();
};

const onTimeChange = (service: any, time: string) => {
  const [hours, minutes] = time.split(":").map(Number);
  const merged = new Date(service.start_time);
  merged.setHours(hours, minutes, 0, 0);
  service.start_time = merged;
  pinStartTimes(props.modelValue, props.modelValue.indexOf(service));
  recalcTimes();
};

const getFilteredStaff = (service: any) => {
  const serviceId = service.service_id;
  let list = !serviceId
    ? props.staff
    : props.staff.filter(
        (s: any) =>
          !s.service_ids ||
          s.service_ids.length === 0 ||
          s.service_ids.includes(serviceId),
      );

  const available: any[] = [];
  const overtime: any[] = [];
  for (const s of list) {
    const reason = staffUnavailableReason(s.id, service.start_time, service.duration_override);
    if (!reason) available.push({ ...s, label: s.name });
    else if (reason === "outside_hours" && canBookOvertime.value) {
      overtime.push({ ...s, label: `${s.name} · ${t("bookingServices.outsideHours")}` });
    }
  }
  return [...available, ...overtime];
};

const addService = () => {
  const list = [...props.modelValue];
  let nextStart = new Date(props.baseStartTime);

  if (list.length > 0) {
    const last = list[list.length - 1];
    nextStart = new Date(
      new Date(last.start_time).getTime() +
        (last.duration_override || 60) * 60000,
    );
  }

  list.push({
    service_id: null,
    staff_id: props.defaultStaffId,
    start_time: nextStart,
    duration_override: 60,
    price_override: 0,
  });

  emit("update:modelValue", list);
};

// The service's variations other than the one this row already is.
const otherVariations = (service: any) => {
  if (!service.service_id) return [];
  const found = props.services.find((s: any) => s.id === service.service_id);
  return (found?.variations || []).filter((v: any) => v.name !== service.variation_name);
};

// Adds the variation as a new row right after this one (and after any sauna/
// hammam blocks it generated), starting when it ends, with the same staff.
const addVariationAfter = (index: number, variation: any) => {
  const list = [...props.modelValue];
  const svc = list[index];
  const found = props.services.find((s: any) => s.id === svc.service_id);
  let insertAt = index + 1;
  while (list[insertAt]?._autoGenFor) insertAt++;
  const prev = list[insertAt - 1];
  const start = new Date(
    new Date(prev.start_time).getTime() + (prev.duration_override || 60) * 60000,
  );
  list.splice(insertAt, 0, {
    service_id: svc.service_id,
    staff_id: svc.staff_id,
    start_time: start,
    duration_override: variation.duration_minutes,
    price_override: Number(variation.price),
    variation_name: variation.name,
    _label: `${found?.name || ""} — ${variation.name}`,
  });
  recalcTimes(list);
};

const removeService = (index: number) => {
  const list = [...props.modelValue];
  list.splice(index, 1);
  recalcTimes(list);
};

// `pickedOverride` comes from ServicePickerDialog when a variation (rather
// than the service's own flat price) was chosen — its price/duration wins
// over the base service's, everything else (combo splitting, etc.) is
// unaffected since that's keyed off the service itself, not the variation.
// Works on `list` in place (the caller emits it).
const applyServiceDetails = (
  list: any[],
  index: number,
  pickedOverride?: { duration_minutes: number; price: number },
) => {
  const svc = list[index];
  const found = props.services.find((s: any) => s.id === svc.service_id);

  // Rows immediately after this one that were auto-generated from its
  // previous combo components — drop them before recomputing, so switching
  // the service (combo -> plain, or to a different combo) never stacks
  // stale blocks. They're re-inserted fresh below if still applicable.
  let removeCount = 0;
  while (list[index + 1 + removeCount]?._autoGenFor) {
    removeCount++;
  }
  list.splice(index + 1, removeCount);

  if (found) {
    svc.price_override = Number(pickedOverride ? pickedOverride.price : found.price);
    svc.duration_override = pickedOverride
      ? pickedOverride.duration_minutes
      : found.duration_minutes || 60;

    if (!found.combo_components?.length) {
      // A sauna or hammam booked on its own goes on that room's staff member
      // (left unassigned when the shop has none).
      const place = placeStaffFor(found.name, props.staff);
      if (place.matched) svc.staff_id = found.default_staff_id || place.staffId;
    }
    // A combination becomes one line per part (utils/comboSplit.ts).
    list.splice(index, 1, ...splitCombo(found, svc, props.staff));
  }
  return list;
};

// --- Service picker modal (replaces the old inline dropdown) ---
const pickerIndex = ref<number | null>(null);
const pickerVisible = computed({
  get: () => pickerIndex.value !== null,
  set: (v: boolean) => {
    if (!v) pickerIndex.value = null;
  },
});

const shownCount = computed(() => props.modelValue.filter((row: any) => !props.isHidden(row)).length);

const openPicker = (index: number) => {
  pickerIndex.value = index;
};

const displayName = (service: any) => {
  if (service._label) return service._label;
  const found = props.services.find((s: any) => s.id === service.service_id);
  // variation_name is now persisted (appointment_services.variation_name)
  // independently of price/duration, so it stays correct even after either
  // is edited later — see utils/serviceVariations.ts and BookingDialog's
  // EDIT MODE load, which sets _label from this same field on open.
  if (service.variation_name) {
    return found ? `${found.name} — ${service.variation_name}` : service.variation_name;
  }
  // Legacy fallback, for appointments saved before variation_name existed:
  // reverse-match the saved price/duration against the service's current
  // variation list. Breaks the moment either is edited afterward, which is
  // exactly why new saves no longer rely on this.
  return displayServiceName(found, service.price_override, service.duration_override);
};

// The picker's ticked services, in ticking order: the first goes on the row
// the picker was opened from, each next one in a new row right after the
// previous (after any sauna/hammam rows it generated), same staff member,
// starting when the previous ends.
const onServicePicked = (pickedList: PickedService[]) => {
  if (pickerIndex.value === null || pickedList.length === 0) return;
  const list = [...props.modelValue];
  let at = pickerIndex.value;
  const staffId = list[at]?.staff_id ?? props.defaultStaffId;
  pickedList.forEach((picked, n) => {
    if (n > 0) {
      let insertAt = at + 1;
      while (list[insertAt]?._autoGenFor) insertAt++;
      list.splice(insertAt, 0, { staff_id: staffId, start_time: list[insertAt - 1].start_time, duration_override: 60, price_override: 0 });
      at = insertAt;
    }
    const svc = list[at];
    svc.service_id = picked.service_id;
    svc._label = picked.name;
    // Saved alongside price/duration so which variation this row is survives
    // later edits to either (see utils/serviceVariations.ts) — always
    // overwritten here, including to null, since switching services/
    // variations must never leave a stale variation_name from a previous pick.
    svc.variation_name = picked.variation_name;
    svc.combo_service_id = null; // a different service: no longer part of a combination
    svc.service_archived = false;
    svc._manualStart = false;
    applyServiceDetails(list, at, { duration_minutes: picked.duration_minutes, price: picked.price });
  });
  fitGiftCardRows(list);
  recalcTimes(list);
};

// The gift-card staff member's lines last 10 minutes (utils/giftCardStaff.ts):
// set when a service is picked for one or a line is moved onto it.
const onGiftCard = (row: any) => isGiftCardStaff(row?.staff_id, props.staff);
const fitGiftCardRows = (list: any[]) => {
  for (const row of list) if (onGiftCard(row)) row.duration_override = GIFT_CARD_MINUTES;
};
const onStaffChanged = (row: any) => {
  if (!onGiftCard(row) || row.duration_override === GIFT_CARD_MINUTES) return;
  row.duration_override = GIFT_CARD_MINUTES;
  recalcTimes();
};

// --- Reordering (drag and drop) ---
// Stable keys for the rows (not stored on them, so nothing extra is saved).
const rowKeys = new WeakMap<object, number>();
let nextRowKey = 0;
const keyFor = (row: object) => {
  if (!rowKeys.has(row)) rowKeys.set(row, ++nextRowKey);
  return rowKeys.get(row)!;
};
// A row and the rows generated from it (a combo's sauna/hammam blocks) move together.
const rowGroups = computed(() => {
  const groups: { key: number; rows: any[] }[] = [];
  for (const row of props.modelValue) {
    const last = groups[groups.length - 1];
    const prev = last?.rows[last.rows.length - 1];
    const belongs = row._autoGenFor && prev && (prev.service_id === row._autoGenFor || prev._autoGenFor === row._autoGenFor);
    if (belongs) last.rows.push(row);
    else groups.push({ key: keyFor(row), rows: [row] });
  }
  return groups;
});
// New order: all rows follow each other again, from the first row's start.
const onReorder = (groups: { rows: any[] }[]) => {
  const start = props.modelValue[0]?.start_time;
  const list = groups.flatMap((g) => g.rows);
  if (list.length === 0) return;
  list.forEach((row) => (row._manualStart = false));
  list[0].start_time = new Date(start);
  recalcTimes(list);
};

const recalcTimes = (existingList?: any[]) => {
  const list = existingList || [...props.modelValue];

  if (list.length <= 1) {
    if (existingList) emit("update:modelValue", list);
    return;
  }

  let currentStart = new Date(list[0].start_time);

  for (let i = 0; i < list.length; i++) {
    if (i > 0 && list[i]._manualStart) {
      currentStart = new Date(list[i].start_time);
    } else {
      list[i].start_time = new Date(currentStart);
    }
    currentStart = new Date(
      currentStart.getTime() + (list[i].duration_override || 60) * 60000,
    );
  }

  emit("update:modelValue", list);
};
</script>

<style scoped>
/* The row being dragged leaves a faint placeholder where it will land. */
:deep(.drag-ghost) {
  opacity: 0.4;
}
</style>
